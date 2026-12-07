import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { compare } from "bcryptjs";
import { z } from "zod";
import { digest, HttpError, id, jsonBody, staff, type Actor } from "./security";

export function authentication(env: Env) {
  return betterAuth({
    database: env.DB,
    secret: env.AUTH_SECRET,
    baseURL: env.APP_ORIGIN,
    trustedOrigins: [env.APP_ORIGIN],
    advanced: { database: { generateId: () => crypto.randomUUID() } },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      // Signup is never exposed by the Worker. Only the staff-only invitation command calls it.
      password: {
        hash: hashPassword,
        verify: ({ hash, password }) =>
          /^\$2[aby]\$/.test(hash)
            ? compare(password, hash)
            : verifyPassword({ hash, password }),
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    plugins: [bearer()],
  });
}

export async function actorFor(request: Request, env: Env): Promise<Actor> {
  const session = await authentication(env).api.getSession({
    headers: request.headers,
  });
  if (!session) throw new HttpError(401, "Inicia sesión para continuar.");
  const profile = await env.DB.prepare(
    "SELECT id,role,status,email,timezone FROM profiles WHERE id=?",
  )
    .bind(session.user.id)
    .first<Actor>();
  if (!profile) throw new HttpError(401, "La cuenta no está disponible.");
  return profile;
}

export async function rateLimit(
  env: Env,
  key: string,
  maximum: number,
  seconds: number,
) {
  const current = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits(key,attempts,resets_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN resets_at<=? THEN 1 ELSE attempts+1 END,resets_at=CASE WHEN resets_at<=? THEN excluded.resets_at ELSE resets_at END RETURNING attempts`,
  )
    .bind(await digest(key), current + seconds * 1000, current, current)
    .first<{ attempts: number }>();
  if (!row || row.attempts > maximum)
    throw new HttpError(429, "Demasiados intentos. Espera un momento.");
}

export async function generateActivation(
  env: Env,
  email: string,
  kind: "invite" | "recovery",
  fullName?: string,
) {
  email = email.toLowerCase();
  let user = await env.DB.prepare(
    "SELECT id,email,name FROM user WHERE email=?",
  )
    .bind(email)
    .first<{ id: string; email: string; name: string }>();
  if (!user && kind === "invite") {
    const result = await authentication(env).api.signUpEmail({
      body: {
        email,
        name: fullName || email,
        password: crypto.randomUUID() + crypto.randomUUID(),
      },
    });
    user = { id: result.user.id, email, name: result.user.name };
    await env.DB.prepare(
      "INSERT INTO profiles(id,email,full_name) VALUES(?,?,?)",
    )
      .bind(user.id, email, user.name)
      .run();
  }
  if (!user) throw new HttpError(404, "No se encontró la cuenta.");
  const token =
    crypto.randomUUID().replaceAll("-", "") +
    crypto.randomUUID().replaceAll("-", "");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM activation_tokens WHERE user_id=?").bind(
      user.id,
    ),
    env.DB.prepare(
      "INSERT INTO activation_tokens(hash,user_id,kind,expires_at) VALUES(?,?,?,?)",
    ).bind(await digest(token), user.id, kind, Date.now() + 3600000),
  ]);
  return {
    user: { id: user.id, email: user.email },
    properties: { hashed_token: token },
  };
}

async function assertManagedUser(env: Env, actor: Actor, userId: string) {
  if (actor.role === "superadmin") return;
  staff(actor);
  const target = await env.DB.prepare("SELECT role FROM profiles WHERE id=?")
    .bind(userId)
    .first<{ role: string }>();
  if (target?.role !== "client") throw new HttpError(403, "No tienes permiso.");
  const owner = await env.DB.prepare(
    "SELECT coach_id FROM clients WHERE user_id=?",
  )
    .bind(userId)
    .first<{ coach_id: string }>();
  if (owner && owner.coach_id !== actor.id)
    throw new HttpError(403, "No tienes permiso.");
}

export async function authCommand(
  request: Request,
  env: Env,
  command: string,
  ctx: ExecutionContext,
) {
  const auth = authentication(env);
  if (command === "user") {
    try {
      const session = await auth.api.getSession({ headers: request.headers });
      return {
        user: session
          ? { id: session.user.id, email: session.user.email }
          : null,
      };
    } catch {
      return { user: null };
    }
  }
  const body = await jsonBody(request);
  if (command === "login") {
    const input = z
      .object({
        email: z.email().toLowerCase(),
        password: z.string().min(1).max(128),
      })
      .parse(body);
    await rateLimit(env, `login:${input.email}`, 20, 900);
    const result = await auth.api.signInEmail({ body: input });
    const profile = await env.DB.prepare(
      "SELECT role,status FROM profiles WHERE id=?",
    )
      .bind(result.user.id)
      .first<{ role: string; status: string }>();
    const client =
      profile?.role === "client"
        ? await env.DB.prepare("SELECT status FROM clients WHERE user_id=?")
            .bind(result.user.id)
            .first<{ status: string }>()
        : null;
    if (
      profile?.status !== "active" ||
      (profile.role === "client" && client?.status !== "active")
    ) {
      await env.DB.prepare("DELETE FROM session WHERE token=?")
        .bind(result.token)
        .run();
      const paused = profile?.status === "paused" || client?.status === "paused";
      throw new HttpError(
        403,
        paused && profile?.role === "client"
          ? "Tu asesoría está pausada. Contacta con tu entrenador por el medio en que recibiste la invitación."
          : paused
            ? "Tu cuenta está pausada. Contacta con Jhon."
            : "Tu acceso aún no está activo. Contacta con Jhon.",
      );
    }
    return {
      token: result.token,
      user: { id: result.user.id, email: result.user.email },
    };
  }
  if (command === "activate") {
    const input = z
      .object({
        token_hash: z.string().min(32).max(256),
        type: z.enum(["invite", "recovery"]),
      })
      .parse(body);
    const token = await env.DB.prepare(
      "DELETE FROM activation_tokens WHERE hash=? AND kind=? AND expires_at>? RETURNING user_id",
    )
      .bind(await digest(input.token_hash), input.type, Date.now())
      .first<{ user_id: string }>();
    if (!token)
      throw new HttpError(401, "El enlace ha caducado o ya fue utilizado.");
    const session = await (
      await auth.$context
    ).internalAdapter.createSession(token.user_id);
    if (!session) throw new HttpError(503, "No se pudo activar la sesión.");
    return { token: session.token };
  }
  if (command === "recover") {
    const { email } = z.object({ email: z.email().toLowerCase() }).parse(body);
    if (!env.EMAIL_API_KEY || !env.EMAIL_FROM)
      throw new HttpError(
        503,
        "El correo de recuperación aún no está conectado. Pide a Jhon renovar tu enlace.",
      );
    await rateLimit(env, `recovery:${email}`, 3, 3600);
    const user = await env.DB.prepare("SELECT id FROM user WHERE email=?")
      .bind(email)
      .first();
    if (user) {
      const activation = await generateActivation(env, email, "recovery");
      const url = new URL("/auth/confirm", env.APP_ORIGIN);
      url.searchParams.set("token_hash", activation.properties.hashed_token);
      url.searchParams.set("type", "recovery");
      url.searchParams.set("next", "/activar");
      ctx.waitUntil(
        fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${env.EMAIL_API_KEY}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: email,
            subject: "Recupera tu acceso · Fitness Coach",
            text: `Elige tu nueva contraseña en ${url}. El enlace es personal, de un solo uso y caduca en una hora.`,
          }),
        }).then((r) => {
          if (!r.ok)
            console.error(
              JSON.stringify({
                event: "recovery_email_failed",
                status: r.status,
              }),
            );
        }),
      );
    }
    return {};
  }
  const actor = await actorFor(request, env);
  if (command === "logout") {
    await auth.api.signOut({ headers: request.headers });
    return {};
  }
  if (command === "password") {
    const { password } = z
      .object({ password: z.string().min(12).max(128) })
      .parse(body);
    const context = await auth.$context;
    const hash = await context.password.hash(password);
    const account = await env.DB.prepare(
      "SELECT id FROM account WHERE userId=? AND providerId='credential'",
    )
      .bind(actor.id)
      .first();
    if (account) await context.internalAdapter.updatePassword(actor.id, hash);
    else
      await context.internalAdapter.createAccount({
        userId: actor.id,
        accountId: actor.id,
        providerId: "credential",
        password: hash,
      });
    const current = request.headers.get("authorization")?.slice(7);
    await env.DB.prepare("DELETE FROM session WHERE userId=? AND token<>?")
      .bind(actor.id, current || "")
      .run();
    await env.DB.prepare(
      "UPDATE user SET emailVerified=1,updatedAt=? WHERE id=?",
    )
      .bind(Date.now(), actor.id)
      .run();
    return { user: { id: actor.id, email: actor.email } };
  }
  if (command === "admin-link") {
    staff(actor);
    const input = z
      .object({
        type: z.enum(["invite", "recovery"]),
        email: z.email().toLowerCase(),
        options: z
          .object({
            data: z.object({ full_name: z.string().max(150) }).optional(),
            redirectTo: z.string().optional(),
          })
          .optional(),
      })
      .parse(body);
    const target = await env.DB.prepare(
      "SELECT id,role FROM profiles WHERE email=?",
    )
      .bind(input.email)
      .first<{ id: string; role: string }>();
    if (target) await assertManagedUser(env, actor, target.id);
    if (input.type === "invite" && target)
      throw new HttpError(409, "El correo ya tiene una cuenta.");
    return generateActivation(
      env,
      input.email,
      input.type,
      input.options?.data?.full_name,
    );
  }
  if (command === "admin-delete") {
    const { user_id } = z.object({ user_id: id }).parse(body);
    await assertManagedUser(env, actor, user_id);
    if (actor.id === user_id)
      throw new HttpError(403, "No puedes eliminar tu propia cuenta.");
    await env.DB.prepare("DELETE FROM user WHERE id=?").bind(user_id).run();
    return {};
  }
  throw new HttpError(404, "No existe esta operación.");
}
