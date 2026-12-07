"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PHOTO_BYTES, type PlanDocument } from "@/lib/coaching";
import { adminDb, appOrigin, serverDb } from "@/lib/backend/server";
import { getProfile, requireProfile, requireStaff, homeFor } from "@/lib/auth";
import {
  activityRegistrationMessage,
  dayInZone,
  planDataSchema,
  videoEmbed,
  workoutSetsSchema,
  type ActionResult,
  type WorkoutSaveResult,
} from "@/lib/domain";
const uuid = z.string().uuid();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v,
    "Fecha inválida.",
  );
const short = z.string().trim().min(1).max(150);
const optional = z.string().trim().max(5000).default("");
const appUrl = appOrigin;
function done(message = "Cambios guardados.", id?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message, id };
}
function failure(error: unknown): ActionResult {
  if (error instanceof z.ZodError)
    return {
      ok: false,
      message: error.issues[0]?.message || "Revisa los campos.",
    };
  const message = error instanceof Error ? error.message : "";
  if (message.includes("NEXT_REDIRECT")) throw error;
  return {
    ok: false,
    message:
      message.startsWith("No ") ||
      message.startsWith("Falta") ||
      message.startsWith("Debes") ||
      message.startsWith("El ") ||
      message.startsWith("La ") ||
      message.startsWith("Las ")
        ? message
        : "No se pudo guardar. Revisa los datos e inténtalo de nuevo.",
  };
}
function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
async function clientAccess(id: string) {
  uuid.parse(id);
  const db = await serverDb();
  const result = await db.from("clients").select("*").eq("id", id).single();
  check(result.error);
  if (!result.data) throw new Error("No tienes acceso a este asesorado.");
  return result.data;
}
export async function login(
  _previous: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const parsed = z
    .object({ email: z.email(), password: z.string().min(1) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { ok: false, message: "Introduce un correo y contraseña válidos." };
  const db = await serverDb();
  const { error } = await db.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      ok: false,
      message: error.status === 403 ? error.message : "Correo o contraseña incorrectos.",
    };
  }
  const profile = await getProfile();
  if (!profile || profile.status !== "active") {
    await db.auth.signOut();
    return { ok: false, message: "Tu cuenta está pausada. Contacta con Jhon." };
  }
  redirect(homeFor(profile));
}
export async function signOut() {
  const db = await serverDb();
  await db.auth.signOut();
  redirect("/login");
}
export async function forgotPassword(
  _p: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  try {
    const email = z.email().parse(form.get("email"));
    const db = await serverDb();
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl()}/auth/confirm?next=/activar`,
    });
    if (error)
      return {
        ok: false,
        message:
          "No se pudo enviar el correo. Contacta con Jhon para recuperar el acceso.",
      };
    return {
      ok: true,
      message:
        "Si el correo tiene una cuenta, recibirás un enlace para recuperar el acceso.",
    };
  } catch (e) {
    return failure(e);
  }
}
export async function setPassword(
  _p: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  try {
    const password = z
      .string()
      .min(12, "Utiliza al menos 12 caracteres.")
      .max(128)
      .parse(form.get("password"));
    if (password !== form.get("confirm"))
      throw new Error("Las contraseñas no coinciden.");
    const db = await serverDb();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user)
      throw new Error("El enlace ha caducado. Pide una nueva invitación.");
    const service = adminDb();
    const { data: invites, error: invError } = await service
      .from("invitations")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    check(invError);
    const invitation = invites?.[0];
    if (
      invitation &&
      invitation.email.toLowerCase() !== user.email?.toLowerCase()
    )
      throw new Error("La invitación no corresponde a tu cuenta.");
    check((await db.auth.updateUser({ password })).error);
    if (invitation) {
      check(
        (
          await service
            .from("profiles")
            .update({ role: invitation.intended_role, status: "active" })
            .eq("id", user.id)
        ).error,
      );
      if (invitation.client_id)
        check(
          (
            await service
              .from("clients")
              .update({ status: "active" })
              .eq("id", invitation.client_id)
              .eq("user_id", user.id)
          ).error,
        );
      check(
        (
          await service
            .from("invitations")
            .update({ status: "accepted" })
            .eq("id", invitation.id)
        ).error,
      );
    }
    return done("Tu cuenta está lista. Ya puedes entrar.");
  } catch (e) {
    return failure(e);
  }
}
export async function inviteUser(payload: unknown): Promise<ActionResult> {
  let createdUser: string | undefined, createdClient: string | undefined;
  try {
    const actor = await requireStaff();
    const input = z
      .object({
        email: z.email().transform((v) => v.toLowerCase()),
        full_name: short,
        role: z.enum(["coach", "client"]),
        coach_id: uuid.optional(),
        referral_code: z.string().trim().toUpperCase().max(20).optional(),
      })
      .parse(payload);
    if (input.role === "coach" && actor.role !== "superadmin")
      throw new Error("No puedes invitar entrenadores.");
    const coachId =
      actor.role === "coach" ? actor.id : input.coach_id || actor.id;
    const service = adminDb();
    if (input.role === "client") {
      const { data: coach } = await service
        .from("profiles")
        .select("role,status")
        .eq("id", coachId)
        .single();
      if (
        !coach ||
        !["coach", "superadmin"].includes(coach.role) ||
        coach.status !== "active"
      )
        throw new Error("El entrenador no está disponible.");
    }
    let referrer: { id: string; full_name: string } | null = null;
    if (input.role === "client" && input.referral_code) {
      const { data, error } = await service
        .from("clients")
        .select("id,full_name")
        .eq("referral_code", input.referral_code)
        .eq("coach_id", coachId)
        .maybeSingle();
      check(error);
      if (!data) throw new Error("El código de referido no es válido para este entrenador.");
      referrer = { id: data.id, full_name: data.full_name };
    }
    const { data: existing } = await service
      .from("profiles")
      .select("id,role")
      .eq("email", input.email)
      .maybeSingle();
    if (existing)
      throw new Error(
        "El correo ya tiene una cuenta. Utiliza la opción de renovar enlace en su ficha.",
      );
    const link = await service.auth.admin.generateLink({
      type: "invite",
      email: input.email,
      options: {
        data: { full_name: input.full_name },
        redirectTo: `${appUrl()}/auth/confirm?next=/activar`,
      },
    });
    check(link.error);
    if (!link.data?.user || !link.data.properties?.hashed_token)
      throw new Error("No se pudo generar la invitación.");
    createdUser = link.data.user.id;
    if (input.role === "client") {
      const { data, error } = await service
        .from("clients")
        .insert({
          user_id: createdUser,
          coach_id: coachId,
          full_name: input.full_name,
          email: input.email,
        })
        .select("id")
        .single();
      check(error);
      createdClient = data!.id;
    }
    check(
      (
        await service.from("invitations").insert({
          client_id: createdClient || null,
          user_id: createdUser,
          email: input.email,
          created_by: actor.id,
          intended_role: input.role,
        })
      ).error,
    );
    if (referrer && createdClient)
      check(
        (
          await service.from("referrals").insert({
            client_id: referrer.id,
            referred_client_id: createdClient,
            name: input.full_name,
          })
        ).error,
      );
    const result = done(
      referrer
        ? `Invitación creada. Atribución aplicada a ${referrer.full_name}. Comparte el enlace de forma privada.`
        : "Invitación creada. Comparte el enlace de forma privada.",
      createdClient,
    );
    return {
      ...result,
      url: `${appUrl()}/auth/confirm?token_hash=${encodeURIComponent(link.data.properties.hashed_token)}&type=invite&next=/activar`,
    };
  } catch (e) {
    if (createdClient)
      await adminDb().from("clients").delete().eq("id", createdClient);
    if (createdUser) await adminDb().auth.admin.deleteUser(createdUser);
    return failure(e);
  }
}
export async function renewInvitation(clientId: string): Promise<ActionResult> {
  try {
    await requireStaff();
    const client = await clientAccess(clientId);
    const service = adminDb();
    const link = await service.auth.admin.generateLink({
      type: "recovery",
      email: client.email,
      options: { redirectTo: `${appUrl()}/auth/confirm?next=/activar` },
    });
    check(link.error);
    if (!link.data?.properties) throw new Error("No se pudo crear el enlace.");
    return {
      ok: true,
      message: "Comparte este enlace de acceso de forma privada.",
      url: `${appUrl()}/auth/confirm?token_hash=${encodeURIComponent(link.data.properties.hashed_token)}&type=recovery&next=/activar`,
    };
  } catch (e) {
    return failure(e);
  }
}
export async function renewStaffInvitation(
  invitationId: string,
): Promise<ActionResult> {
  try {
    const actor = await requireStaff();
    if (actor.role !== "superadmin")
      throw new Error("No tienes permisos de superadmin.");
    uuid.parse(invitationId);
    const db = adminDb();
    const { data: invite, error } = await db
      .from("invitations")
      .select("email,status,intended_role")
      .eq("id", invitationId)
      .single();
    check(error);
    if (
      !invite ||
      invite.status !== "pending" ||
      invite.intended_role !== "coach"
    )
      throw new Error("La invitación ya no está pendiente.");
    const link = await db.auth.admin.generateLink({
      type: "recovery",
      email: invite.email,
    });
    check(link.error);
    if (!link.data?.properties)
      throw new Error("No se pudo generar el enlace.");
    return {
      ok: true,
      message: "Comparte el enlace únicamente con el entrenador.",
      url: `${appUrl()}/auth/confirm?token_hash=${encodeURIComponent(link.data.properties.hashed_token)}&type=recovery&next=/activar`,
    };
  } catch (error) {
    return failure(error);
  }
}
export async function saveClient(
  clientId: string,
  payload: unknown,
): Promise<ActionResult> {
  try {
    const actor = await requireProfile();
    const client = await clientAccess(clientId);
    const db = await serverDb();
    if (actor.role === "client") {
      const details = z.record(z.string(), z.string().max(1500)).parse(payload);
      check(
        (await db.from("clients").update({ details }).eq("id", clientId)).error,
      );
    } else {
      const input = z
        .object({
          full_name: short,
          status: z.enum(["invited", "active", "paused", "archived"]),
          details: z.record(z.string(), z.string().max(1500)),
        })
        .parse(payload);
      check((await db.from("clients").update(input).eq("id", clientId)).error);
      if (client.user_id)
        check(
          (
            await adminDb()
              .from("profiles")
              .update({
                full_name: input.full_name,
                status: ["paused", "archived"].includes(input.status)
                  ? input.status
                  : "active",
              })
              .eq("id", client.user_id)
              .eq("role", "client")
          ).error,
        );
    }
    return done();
  } catch (e) {
    return failure(e);
  }
}
export async function deleteClient(
  clientId: string,
  confirmation: string,
): Promise<ActionResult> {
  try {
    const actor = await requireStaff();
    const c = await clientAccess(clientId);
    if (confirmation !== c.full_name)
      throw new Error("Debes escribir el nombre completo del asesorado.");
    const service = adminDb();
    const authProfile = c.user_id
      ? await service
          .from("profiles")
          .select("role")
          .eq("id", c.user_id)
          .single()
      : null;
    if (authProfile) check(authProfile.error);
    const { data: files, error } = await service
      .from("files")
      .select("path")
      .eq("client_id", clientId);
    check(error);
    if (files?.length)
      check(
        (
          await service.storage
            .from("coach-private")
            .remove(files.map((f) => f.path))
        ).error,
      );
    check((await service.from("clients").delete().eq("id", clientId)).error);
    if (c.user_id && authProfile?.data?.role === "client")
      check((await service.auth.admin.deleteUser(c.user_id)).error);
    revalidatePath("/", "layout");
    redirect(`${homeFor(actor)}/asesorados`);
  } catch (e) {
    return failure(e);
  }
}
export async function saveLibrary(payload: unknown): Promise<ActionResult> {
  try {
    const actor = await requireStaff();
    const input = z
      .object({
        id: uuid.optional(),
        coach_id: uuid.optional(),
        kind: z.enum([
          "exercise",
          "academy",
          "training_template",
          "nutrition_template",
        ]),
        title: short,
        description: optional,
        category: z.string().max(100).default(""),
        video_url: z.string().max(1000).default(""),
        published: z.boolean().default(false),
        audience: z.enum(["all", "selected"]).default("all"),
        data: z.unknown().default({}),
        client_ids: z
          .array(uuid)
          .max(1000)
          .transform((v) => [...new Set(v)])
          .default([]),
      })
      .parse(payload);
    if (input.video_url && !videoEmbed(input.video_url))
      throw new Error("El vídeo debe ser una URL HTTPS de YouTube o Vimeo.");
    if (input.kind.endsWith("_template"))
      input.data = planDataSchema.parse(input.data);
    const db = await serverDb();
    let owner = actor.role === "coach" ? actor.id : input.coach_id || actor.id;
    if (input.id) {
      const r = await db
        .from("library_items")
        .select("coach_id")
        .eq("id", input.id)
        .single();
      check(r.error);
      owner = r.data!.coach_id;
    }
    for (const cid of input.client_ids) {
      const client = await clientAccess(cid);
      if (client.coach_id !== owner)
        throw new Error(
          "El contenido debe pertenecer al entrenador del asesorado.",
        );
    }
    const { id, client_ids, ...values } = input;
    const record = { ...values, coach_id: owner };
    const query = id
      ? db.from("library_items").update(record).eq("id", id)
      : db.from("library_items").insert(record);
    const saved = await query.select("id").single();
    check(saved.error);
    if (input.kind === "academy") {
      for (const cid of client_ids) await clientAccess(cid);
      check(
        (
          await db
            .from("academy_assignments")
            .delete()
            .eq("item_id", saved.data!.id)
        ).error,
      );
      if (client_ids.length)
        check(
          (
            await db.from("academy_assignments").insert(
              client_ids.map((client_id) => ({
                item_id: saved.data!.id,
                client_id,
              })),
            )
          ).error,
        );
    }
    return done("Contenido guardado.", saved.data!.id);
  } catch (e) {
    return failure(e);
  }
}
export async function assignPlan(payload: unknown): Promise<ActionResult> {
  try {
    const actor = await requireStaff();
    const input = z
      .object({
        client_id: uuid,
        kind: z.enum(["training", "nutrition"]),
        title: short,
        starts_on: date,
        ends_on: date,
        data: planDataSchema,
        template_id: uuid.nullable().default(null),
        replaces_id: uuid.nullable().default(null),
      })
      .parse(payload);
    if (input.ends_on < input.starts_on)
      throw new Error("La fecha final debe ser posterior al inicio.");
    await clientAccess(input.client_id);
    for (const day of input.data.days)
      for (const item of day.items)
        if (item.video_url && !videoEmbed(item.video_url))
          throw new Error("El vídeo debe ser de YouTube o Vimeo.");
    const db = await serverDb();
    const result = await db.rpc("assign_plan", {
      p_client_id: input.client_id,
      p_kind: input.kind,
      p_title: input.title,
      p_start: input.starts_on,
      p_end: input.ends_on,
      p_data: input.data,
      p_template_id: input.template_id,
      p_replaces_id: input.replaces_id,
    });
    check(result.error);
    // Files are copied too, so later template edits cannot replace an assigned PDF.
    let missingDocuments = false;
    let publicationPending = false;
    const source = input.replaces_id
      ? ["plan_id", input.replaces_id]
      : input.template_id
        ? ["library_id", input.template_id]
        : null;
    if (source) {
      const [docs, publications] = await Promise.all([
        db.from("files").select("id,path,name").eq(source[0], source[1]).eq("kind", "pdf"),
        input.replaces_id
          ? db.call<Record<string, PlanDocument>>("/documents/list", {
              clientId: input.client_id,
              planId: input.replaces_id,
            })
          : null,
      ]);
      const publication = input.replaces_id
        ? publications?.data?.[input.replaces_id]
        : undefined;
      publicationPending = Boolean(publications?.error || publication);
      missingDocuments = Boolean(docs.error);
      for (const doc of docs.data || []) {
        const id = crypto.randomUUID(),
          path = `${input.client_id}/${id}.pdf`;
        const copied = await db.storage
          .from("coach-private")
          .copy(doc.path, path);
        if (copied.error) {
          missingDocuments = true;
          continue;
        }
        const added = await db.from("files").insert({
          id,
          client_id: input.client_id,
          plan_id: result.data,
          uploaded_by: actor.id,
          path,
          name: doc.name,
          kind: "pdf",
        });
        if (added.error) {
          missingDocuments = true;
          await db.storage.from("coach-private").remove([path]);
          continue;
        }
        if (publication?.fileId === doc.id) {
          const { error } = await db.call("/documents/approve", {
            planId: result.data,
            fileId: id,
            sections: publication.sections,
          });
          publicationPending = Boolean(error);
        }
      }
    }
    const messages = ["Plan asignado."];
    if (missingDocuments)
      messages.push("Faltan PDF por copiar. Adjunta los archivos en el plan del asesorado.");
    if (publicationPending)
      messages.push("Vuelve a publicar el texto del PDF desde la nueva versión.");
    if (messages.length === 1) messages.push("El historial se conserva.");
    return done(messages.join(" "), result.data || undefined);
  } catch (e) {
    return failure(e);
  }
}
export async function saveRecord(
  kind: string,
  payload: unknown,
): Promise<ActionResult> {
  try {
    const actor = await requireProfile();
    const db = await serverDb();
    const raw = z.record(z.string(), z.unknown()).parse(payload);
    const clientId = uuid.parse(raw.client_id);
    await clientAccess(clientId);
    let table = "",
      record: Record<string, unknown> = {},
      conflict: string | undefined;
    switch (kind) {
      case "measurement":
        table = "measurements";
        record = z
          .object({
            client_id: uuid,
            day: date,
            weight: z.number().min(1).max(599).nullable(),
            body_fat: z.number().min(0).max(100).nullable(),
            muscle: z.number().min(1).max(599).nullable(),
            chest: z.number().min(1).max(500).nullable(),
            waist: z.number().min(1).max(500).nullable(),
            hip: z.number().min(1).max(500).nullable(),
            arm: z.number().min(1).max(300).nullable(),
            leg: z.number().min(1).max(300).nullable(),
          })
          .parse(raw);
        conflict = "client_id,day";
        break;
      case "checkin":
        table = "check_ins";
        record = z
          .object({
            client_id: uuid,
            day: date,
            energy: z.number().int().min(1).max(5),
            sleep: z.number().min(0).max(24),
            comments: optional,
          })
          .parse(raw);
        conflict = "client_id,day";
        break;
      case "ticket":
        table = "support_tickets";
        record = z
          .object({
            client_id: uuid,
            title: short,
            body: z.string().min(1).max(5000),
          })
          .parse(raw);
        break;
      case "note":
        await requireStaff();
        table = "coach_notes";
        record = {
          ...z
            .object({ client_id: uuid, body: z.string().min(1).max(5000) })
            .parse(raw),
          author_id: actor.id,
        };
        break;
      case "payment":
        await requireStaff();
        table = "payments";
        record = z
          .object({
            client_id: uuid,
            title: short,
            amount: z.number().int().positive().max(999999999),
            due_on: date,
          })
          .parse(raw);
        break;
      case "referral":
        await requireStaff();
        table = "referrals";
        record = z
          .object({
            client_id: uuid,
            name: short,
            status: z.enum(["invited", "converted", "rewarded"]),
            reward: z.string().max(500).default(""),
          })
          .parse(raw);
        break;
      case "academy_progress":
        table = "academy_progress";
        record = z
          .object({
            client_id: uuid,
            item_id: uuid,
            favorite: z.boolean().optional(),
            watched: z.boolean().optional(),
          })
          .refine(
            ({ favorite, watched }) => favorite !== undefined || watched !== undefined,
            "No hay cambios en el recurso.",
          )
          .parse(raw);
        conflict = "client_id,item_id";
        break;
      case "activity": {
        table = "activity_logs";
        const activity = z
          .object({
            client_id: uuid,
            plan_id: uuid,
            day: date,
            kind: z.literal("meal"),
            item_key: z.string().max(150),
            completed: z.boolean(),
            data: z.object({
              notes: optional,
              sets: workoutSetsSchema.default([]),
            }),
          })
          .parse(raw);
        record = activity;
        const { data: p, error } = await db
          .from("plans")
          .select("*")
          .eq("id", activity.plan_id)
          .eq("client_id", clientId)
          .single();
        check(error);
        if (
          !p ||
          (p.superseded_on && activity.day >= p.superseded_on) ||
          activity.day < p.starts_on ||
          activity.day > p.ends_on
        )
          throw new Error("El plan no está activo para esta fecha.");
        if (activity.day > dayInZone(actor.timezone))
          throw new Error(activityRegistrationMessage(activity.day));
        conflict = "client_id,plan_id,day,kind,item_key";
        break;
      }
      default:
        throw new Error("No existe esta operación.");
    }
    const r = conflict
      ? await db
          .from(table)
          .upsert(record, { onConflict: conflict })
          .select("id")
          .single()
      : await db.from(table).insert(record).select("id").single();
    check(r.error);
    return done("Registro guardado.", r.data?.id);
  } catch (e) {
    return failure(e);
  }
}
export async function saveWorkoutProgress(payload: unknown): Promise<WorkoutSaveResult> {
  try {
    await requireProfile();
    const db = await serverDb();
    const { data, error } = await db.rpc("save_workout_progress", payload);
    if (error?.status === 409) {
      revalidatePath("/", "layout");
      return { ok: false, conflict: true, message: error.message };
    }
    check(error);
    return done("Registro guardado.", data ?? undefined);
  } catch (error) {
    return failure(error);
  }
}
export async function reviewRecord(
  kind: string,
  id: string,
  payload: unknown,
): Promise<ActionResult> {
  try {
    await requireStaff();
    uuid.parse(id);
    const db = await serverDb();
    const input = z
      .object({
        response: z.string().max(5000).default(""),
        status: z.string().optional(),
        receiptIds: z.array(uuid).max(1000).optional(),
        reward: z.string().max(500).optional(),
      })
      .parse(payload);
    if (kind === "payment") {
      const { error } = await db.call("/payments/review", {
        paymentId: id,
        status: input.status,
        response: input.response,
        receiptIds: input.receiptIds,
      });
      if (error) return { ok: false, message: error.message };
      return done("Revisión guardada.");
    }
    const table = (
      {
        checkin: "check_ins",
        ticket: "support_tickets",
        referral: "referrals",
      } as Record<string, string>
    )[kind];
    if (!table) throw new Error("No existe esta operación.");
    const { data: row, error } = await db
      .from(table)
      .select("client_id")
      .eq("id", id)
      .single();
    check(error);
    await clientAccess(row!.client_id);
    let update: Record<string, unknown> = { response: input.response };
    if (kind === "checkin") update.reviewed_at = new Date().toISOString();
    if (kind === "ticket")
      update.status = z.enum(["open", "closed"]).parse(input.status);
    if (kind === "referral")
      update = {
        status: z
          .enum(["invited", "converted", "rewarded"])
          .parse(input.status),
        reward: input.reward || "",
      };
    check((await db.from(table).update(update).eq("id", id)).error);
    return done("Revisión guardada.");
  } catch (e) {
    return failure(e);
  }
}
export async function sendMessage(
  clientId: string,
  body: string,
): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    await clientAccess(clientId);
    const db = await serverDb();
    check(
      (
        await db.from("messages").insert({
          client_id: clientId,
          sender_id: p.id,
          body: z.string().trim().min(1).max(5000).parse(body),
        })
      ).error,
    );
    return done("Mensaje enviado.");
  } catch (e) {
    return failure(e);
  }
}
export async function markRead(clientId: string): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    await clientAccess(clientId);
    const db = await serverDb();
    check(
      (
        await db
          .from("messages")
          .update({ read_at: new Date().toISOString() })
          .eq("client_id", clientId)
          .neq("sender_id", p.id)
          .is("read_at", null)
      ).error,
    );
    return done("");
  } catch (e) {
    return failure(e);
  }
}
export async function readNotifications(): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    const db = await serverDb();
    check(
      (
        await db
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("user_id", p.id)
          .is("read_at", null)
      ).error,
    );
    return done("Notificaciones leídas.");
  } catch (e) {
    return failure(e);
  }
}
export async function saveProfile(payload: unknown): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    const input = z
      .object({
        full_name: short,
        phone: z.string().max(40),
        timezone: z.string().refine((v) => {
          try {
            new Intl.DateTimeFormat("es", { timeZone: v });
            return true;
          } catch {
            return false;
          }
        }, "Zona horaria inválida."),
      })
      .parse(payload);
    const db = await serverDb();
    check((await db.from("profiles").update(input).eq("id", p.id)).error);
    if (p.role === "client")
      check(
        (
          await adminDb()
            .from("clients")
            .update({ full_name: input.full_name })
            .eq("user_id", p.id)
        ).error,
      );
    return done();
  } catch (e) {
    return failure(e);
  }
}
export async function saveSettings(payload: unknown): Promise<ActionResult> {
  try {
    const p = await requireStaff();
    const input = z
      .object({
        brand_name: short,
        tagline: z.string().max(200),
        ai_instructions: z.string().max(5000),
        referral_reward: z.string().max(500),
        support_email: z.union([z.email(), z.literal("")]),
        ai_daily_limit: z.number().int().min(0).max(3),
      })
      .parse(payload);
    const { ai_daily_limit, ...common } = input;
    check(
      (
        await adminDb()
          .from("app_settings")
          .update(p.role === "superadmin" ? input : common)
          .eq("id", 1)
      ).error,
    );
    void ai_daily_limit;
    return done();
  } catch (e) {
    return failure(e);
  }
}
export async function manageAdmin(
  userId: string,
  payload: unknown,
): Promise<ActionResult> {
  try {
    const p = await requireStaff();
    if (p.role !== "superadmin")
      throw new Error("No tienes permisos de superadmin.");
    uuid.parse(userId);
    const input = z
      .object({
        role: z.enum(["coach", "superadmin"]),
        status: z.enum(["active", "paused", "archived"]),
      })
      .parse(payload);
    if (userId === p.id)
      throw new Error("No puedes modificar tus propios permisos.");
    const service = adminDb();
    const { data: target } = await service
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();
    if (!target || target.role === "client")
      throw new Error("No puedes convertir un asesorado en administrador.");
    check(
      (await service.from("profiles").update(input).eq("id", userId)).error,
    );
    return done();
  } catch (e) {
    return failure(e);
  }
}
export async function uploadFile(form: FormData): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024)
      throw new Error("El archivo debe pesar entre 1 byte y 3 MB.");
    const kind = z.enum(["photo", "pdf", "receipt"]).parse(form.get("kind"));
    const clientId = form.get("client_id")
      ? uuid.parse(form.get("client_id"))
      : null;
    const libraryId = form.get("library_id")
      ? uuid.parse(form.get("library_id"))
      : null;
    const db = await serverDb();
    if (clientId) await clientAccess(clientId);
    else {
      await requireStaff();
      if (!libraryId) throw new Error("Falta el contenido de destino.");
      const r = await db
        .from("library_items")
        .select("id")
        .eq("id", libraryId)
        .single();
      check(r.error);
    }
    const body = new Uint8Array(await file.arrayBuffer());
    const mime = file.type;
    const webp = mime === "image/webp" && file.size <= PHOTO_BYTES;
    const pdf = mime === "application/pdf" && new TextDecoder().decode(body.subarray(0, 5)) === "%PDF-";
    if (!webp && !pdf) throw new Error("El archivo debe ser un PDF válido o una foto optimizada en WebP de hasta 350 KiB.");
    if (kind === "photo") {
      if (!webp || !clientId) throw new Error("Falta la foto o el asesorado.");
      const pose = z.enum(["front", "side", "back"]).parse(form.get("pose"));
      const query = new URLSearchParams({ clientId, pose });
      const stored = await db.call<{ id: string }>(`/progress/photo?${query}`, undefined, { body, type: mime });
      check(stored.error);
      return done("Foto mensual guardada.", stored.data?.id);
    }
    const extension = webp ? "webp" : "pdf";
    if (kind === "pdf" && mime !== "application/pdf")
      throw new Error("El adjunto del plan debe ser PDF.");
    const id = crypto.randomUUID(),
      path = `${clientId || `library/${libraryId}`}/${id}.${extension}`;
    const planId = form.get("plan_id") ? uuid.parse(form.get("plan_id")) : null;
    const paymentId = form.get("payment_id")
      ? uuid.parse(form.get("payment_id"))
      : null;
    if (kind === "receipt" && !paymentId)
      throw new Error("Falta el cobro al que pertenece el comprobante.");
    if (paymentId) {
      const r = await db
        .from("payments")
        .select("id")
        .eq("id", paymentId)
        .eq("client_id", clientId)
        .single();
      check(r.error);
    }
    if (planId) {
      const r = await db
        .from("plans")
        .select("id")
        .eq("id", planId)
        .eq("client_id", clientId)
        .single();
      check(r.error);
    }
    const record = {
      id,
      client_id: clientId,
      library_id: libraryId,
      plan_id: planId,
      payment_id: paymentId,
      uploaded_by: p.id,
      path,
      name: file.name.slice(0, 200),
      kind,
      pose: null,
      day: date.parse(form.get("day") || dayInZone(p.timezone)),
    };
    check(
      (
        await db.storage
          .from("coach-private")
          .upload(path, body, { contentType: mime, upsert: false })
      ).error,
    );
    const r = await db.from("files").insert(record);
    if (r.error) {
      await db.storage.from("coach-private").remove([path]);
      check(r.error);
    }
    return done("Archivo guardado.", id);
  } catch (e) {
    return failure(e);
  }
}
export async function signedFile(id: string): Promise<ActionResult> {
  try {
    await requireProfile();
    uuid.parse(id);
    const db = await serverDb();
    const r = await db.from("files").select("path").eq("id", id).single();
    check(r.error);
    const link = await db.storage
      .from("coach-private")
      .createSignedUrl(r.data!.path, 300);
    check(link.error);
    return { ok: true, message: "", url: link.data!.signedUrl };
  } catch (e) {
    return failure(e);
  }
}
export async function removeRecord(
  table: string,
  id: string,
): Promise<ActionResult> {
  try {
    const p = await requireProfile();
    uuid.parse(id);
    if (
      !["files", "library_items", "measurements", "coach_notes"].includes(table)
    )
      throw new Error("No existe esta operación.");
    if (["library_items", "coach_notes"].includes(table)) await requireStaff();
    const db = await serverDb();
    if (table === "files") {
      const r = await db
        .from("files")
        .select("kind,path,uploaded_by")
        .eq("id", id)
        .single();
      check(r.error);
      if (p.role === "client" && r.data!.uploaded_by !== p.id)
        throw new Error("No puedes eliminar este archivo.");
      if (r.data!.kind === "receipt") {
        const { error } = await db.call("/storage/remove-receipt", { fileId: id });
        if (error) return { ok: false, message: error.message };
        return done("Registro eliminado.");
      }
      check(
        (await db.storage.from("coach-private").remove([r.data!.path])).error,
      );
    }
    if (table === "library_items") {
      const r = await db.from("files").select("path").eq("library_id", id);
      check(r.error);
      if (r.data?.length)
        check(
          (
            await db.storage
              .from("coach-private")
              .remove(r.data.map((f) => f.path))
          ).error,
        );
    }
    check((await db.from(table).delete().eq("id", id)).error);
    return done("Registro eliminado.");
  } catch (e) {
    return failure(e);
  }
}
