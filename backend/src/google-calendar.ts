import { z } from "zod";
import { CALL_DURATION, COACH_TIMEZONE } from "../../src/lib/coaching";
import { digest, HttpError, type Actor } from "./security";

const base = "https://www.googleapis.com/calendar/v3";
const tokenUrl = "https://oauth2.googleapis.com/token";
const callback = (env: Env) =>
  new URL("/api/calendar/google/callback", env.APP_ORIGIN).href;
export const googleConfigured = (env: Env) =>
  Boolean(
    env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET &&
      env.GOOGLE_TOKEN_KEY?.length >= 32,
  );
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const decode = (value: string) =>
  Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const tokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});
type Credentials = { access: string; refresh: string; expiresAt: number };
type Connection = {
  calendar_id: string;
  google_subject: string;
  credentials: string;
};
export type GoogleSession = { calendarId: string; access: string };

async function key(env: Env) {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(env.GOOGLE_TOKEN_KEY),
    ),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
async function encrypt(env: Env, coachId: string, credentials: Credentials) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(coachId) },
    await key(env),
    new TextEncoder().encode(JSON.stringify(credentials)),
  );
  return `${encode(iv)}.${encode(new Uint8Array(data))}`;
}
async function decrypt(
  env: Env,
  coachId: string,
  value: string,
): Promise<Credentials> {
  const [iv, data] = value.split(".");
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decode(iv),
      additionalData: new TextEncoder().encode(coachId),
    },
    await key(env),
    decode(data),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
async function requestTokens(env: Env, fields: Record<string, string>) {
  const response = await fetch(tokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      ...fields,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok)
    throw new HttpError(
      503,
      "No se pudo autorizar Google Calendar. Vuelve a conectar tu cuenta.",
    );
  return tokensSchema.parse(await response.json());
}
async function authorizedFetch(
  access: string,
  url: string,
  method = "GET",
  body?: unknown,
) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${access}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
}
async function checked<T>(response: Response): Promise<T> {
  if (!response.ok)
    throw new HttpError(
      503,
      "No se pudo consultar Google Calendar. Inténtalo de nuevo.",
    );
  return (await response.json()) as T;
}
export async function beginGoogle(env: Env, actor: Actor) {
  if (actor.role !== "coach" || actor.status !== "active")
    throw new HttpError(403, "La conexión la autoriza el entrenador.");
  if (!googleConfigured(env))
    throw new HttpError(
      503,
      "La conexión a Google Calendar aún está por configurar.",
    );
  const state = random();
  const verifier = random();
  const challenge = encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM google_calendar_states WHERE expires_at<=? OR coach_id=?",
    ).bind(now, actor.id),
    env.DB.prepare("INSERT INTO google_calendar_states VALUES(?,?,?,?)").bind(
      await digest(state),
      actor.id,
      verifier,
      now + 600_000,
    ),
  ]);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callback(env),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    scope:
      "openid https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.app.created",
  }).toString();
  return { url: url.href };
}
export async function finishGoogle(env: Env, actor: Actor, raw: unknown) {
  if (actor.role !== "coach" || actor.status !== "active")
    throw new HttpError(403, "La conexión la autoriza el entrenador.");
  if (!googleConfigured(env))
    throw new HttpError(
      503,
      "La conexión a Google Calendar aún está por configurar.",
    );
  const { code, state } = z
    .object({ code: z.string().min(1).max(2048), state: z.string().length(43) })
    .parse(raw);
  const result = await env.DB.prepare(
    "DELETE FROM google_calendar_states WHERE state_hash=? AND coach_id=? AND expires_at>? RETURNING verifier",
  )
    .bind(await digest(state), actor.id, Date.now())
    .first<{ verifier: string }>();
  if (!result)
    throw new HttpError(
      400,
      "El enlace de autorización caducó. Vuelve a conectar Google.",
    );
  const tokens = await requestTokens(env, {
    grant_type: "authorization_code",
    code,
    redirect_uri: callback(env),
    code_verifier: result.verifier,
  });
  const identity = z
    .object({ sub: z.string().min(1) })
    .parse(
      await checked(
        await authorizedFetch(
          tokens.access_token,
          "https://openidconnect.googleapis.com/v1/userinfo",
        ),
      ),
    );
  const previous = await env.DB.prepare(
    "SELECT * FROM google_calendar_connections WHERE coach_id=?",
  )
    .bind(actor.id)
    .first<Connection>();
  if (previous && previous.google_subject !== identity.sub)
    throw new HttpError(
      409,
      "Vuelve a conectar la misma cuenta de Google para conservar la agenda de llamadas.",
    );
  const refresh =
    tokens.refresh_token ||
    (previous && (await decrypt(env, actor.id, previous.credentials)).refresh);
  if (!refresh)
    throw new HttpError(
      400,
      "Google no autorizó la conexión permanente. Vuelve a conectar tu cuenta.",
    );
  let calendarId = previous?.calendar_id;
  if (calendarId) {
    const calendar = await authorizedFetch(
      tokens.access_token,
      `${base}/calendars/${encodeURIComponent(calendarId)}`,
    );
    if (calendar.status === 404 || calendar.status === 410)
      calendarId = undefined;
    else if (!calendar.ok)
      throw new HttpError(
        503,
        "No se pudo confirmar el calendario de llamadas.",
      );
  }
  if (!calendarId) {
    const calendar = await checked<{ id: string }>(
      await authorizedFetch(tokens.access_token, `${base}/calendars`, "POST", {
        summary: "Jhon Fitness Coach · Llamadas",
        timeZone: COACH_TIMEZONE,
      }),
    );
    calendarId = calendar.id;
  }
  const saved = await encrypt(env, actor.id, {
    access: tokens.access_token,
    refresh,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
  await env.DB.prepare(
    `INSERT INTO google_calendar_connections VALUES(?,?,?,?)
    ON CONFLICT(coach_id) DO UPDATE SET calendar_id=excluded.calendar_id,credentials=excluded.credentials`,
  )
    .bind(actor.id, identity.sub, calendarId, saved)
    .run();
  return { connected: true };
}
export async function googleSession(
  env: Env,
  coachId: string,
): Promise<GoogleSession> {
  const row = await env.DB.prepare(
    "SELECT * FROM google_calendar_connections WHERE coach_id=?",
  )
    .bind(coachId)
    .first<Connection>();
  if (!googleConfigured(env) || !row)
    throw new HttpError(503, "El entrenador debe conectar Google Calendar.");
  const saved = await decrypt(env, coachId, row.credentials);
  if (saved.expiresAt > Date.now() + 60_000)
    return { calendarId: row.calendar_id, access: saved.access };
  const tokens = await requestTokens(env, {
    grant_type: "refresh_token",
    refresh_token: saved.refresh,
  });
  const encrypted = await encrypt(env, coachId, {
    access: tokens.access_token,
    refresh: tokens.refresh_token || saved.refresh,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
  await env.DB.prepare(
    "UPDATE google_calendar_connections SET credentials=? WHERE coach_id=? AND credentials=?",
  )
    .bind(encrypted, coachId, row.credentials)
    .run();
  return { calendarId: row.calendar_id, access: tokens.access_token };
}

export async function googleBusy(
  session: GoogleSession,
  from: number,
  to: number,
) {
  const result = await checked<{
    calendars: Record<
      string,
      { busy: { start: string; end: string }[]; errors?: unknown[] }
    >;
  }>(
    await authorizedFetch(session.access, `${base}/freeBusy`, "POST", {
      timeMin: new Date(from).toISOString(),
      timeMax: new Date(to).toISOString(),
      items: [{ id: "primary" }, { id: session.calendarId }],
    }),
  );
  const calendars = Object.values(result.calendars);
  if (
    calendars.length < 2 ||
    calendars.some((calendar) => calendar.errors?.length)
  )
    throw new HttpError(
      503,
      "No se pudo comprobar la disponibilidad del entrenador.",
    );
  return calendars.flatMap((calendar) =>
    calendar.busy.map((span) => ({
      start: Date.parse(span.start),
      end: Date.parse(span.end),
    })),
  );
}
function eventUrl(calendarId: string, eventId: string) {
  return `${base}/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`;
}
export async function readGoogleEvent(
  session: GoogleSession,
  calendarId: string,
  eventId: string,
) {
  const response = await authorizedFetch(
    session.access,
    eventUrl(calendarId, eventId),
  );
  if ([404, 410].includes(response.status)) return null;
  return checked<{ status?: string; start?: { dateTime?: string } }>(response);
}
export async function writeGoogleEvent(
  session: GoogleSession,
  calendarId: string,
  eventId: string,
  start: number,
  email: string,
  details: string,
  exists: boolean,
) {
  const body = {
    summary: "Llamada · Jhon Fitness Coach",
    description: details,
    visibility: "private",
    start: {
      dateTime: new Date(start).toISOString(),
      timeZone: COACH_TIMEZONE,
    },
    end: {
      dateTime: new Date(start + CALL_DURATION).toISOString(),
      timeZone: COACH_TIMEZONE,
    },
    attendees: [{ email }],
    guestsCanInviteOthers: false,
  };
  const response = exists
    ? await authorizedFetch(
        session.access,
        `${eventUrl(calendarId, eventId)}?sendUpdates=all`,
        "PATCH",
        body,
      )
    : await authorizedFetch(
        session.access,
        `${base}/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all`,
        "POST",
        { id: eventId, ...body },
      );
  if (response.status === 409) {
    const event = await readGoogleEvent(session, calendarId, eventId);
    if (
      event?.start?.dateTime &&
      Date.parse(event.start.dateTime) === start &&
      event.status !== "cancelled"
    )
      return;
  }
  if (!response.ok)
    throw new HttpError(503, "Google Calendar todavía no confirmó la cita.");
}
export async function deleteGoogleEvent(
  session: GoogleSession,
  calendarId: string,
  eventId: string,
) {
  const response = await authorizedFetch(
    session.access,
    `${eventUrl(calendarId, eventId)}?sendUpdates=all`,
    "DELETE",
  );
  if (!response.ok && ![404, 410].includes(response.status))
    throw new HttpError(
      503,
      "Google Calendar todavía no confirmó la cancelación.",
    );
}
