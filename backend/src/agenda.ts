import { z } from "zod";
import {
  CALL_DURATION,
  COACH_TIMEZONE,
  SLOT_UNAVAILABLE,
  type AgendaData,
  type AppointmentStatus,
  type AppointmentView,
  type AvailabilityWindow,
} from "../../src/lib/coaching";
import { dayInZone, weekday } from "../../src/lib/domain";
import {
  beginGoogle,
  deleteGoogleEvent,
  finishGoogle,
  googleBusy,
  googleConfigured,
  googleSession,
  readGoogleEvent,
  writeGoogleEvent,
} from "./google-calendar";
import { clientScope } from "./policies";
import { HttpError, id, type Actor } from "./security";

const DAY = 86_400_000;
const LEAD = 7_200_000;
const RANGE = 14 * DAY;
const time = z.string().regex(/^(?:[01][0-9]|2[0-3]):(?:00|30)$/);
const windowsSchema = z
  .array(
    z
      .object({
        weekday: z.number().int().min(1).max(7),
        start: time,
        end: z.union([time, z.literal("24:00")]),
      })
      .refine((window) => window.start < window.end),
  )
  .max(21);
type Schedule = { windows: string; call_details: string };
type AgendaClient = { id: string; coach_id: string };
type SyncJob = {
  id: string;
  start_at: number;
  target_at: number | null;
  status: AppointmentStatus;
  calendar_id: string;
  coach_id: string;
  call_details: string;
  revision: number;
  client_id: string;
};
function minutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}
export function availableStarts(windows: AvailabilityWindow[], now: number) {
  const firstDay = dayInZone(COACH_TIMEZONE, new Date(now + LEAD));
  const firstMidnight = Date.parse(`${firstDay}T00:00:00-05:00`);
  const result = new Set<number>();
  for (let midnight = firstMidnight; midnight <= now + RANGE; midnight += DAY) {
    const day = weekday(dayInZone(COACH_TIMEZONE, new Date(midnight)));
    for (const window of windows) {
      if (window.weekday !== day) continue;
      const end = midnight + minutes(window.end) * 60_000;
      for (
        let start = midnight + minutes(window.start) * 60_000;
        start + CALL_DURATION <= end;
        start += CALL_DURATION
      )
        if (start >= now + LEAD && start + CALL_DURATION <= now + RANGE)
          result.add(start);
    }
  }
  return [...result].sort((a, b) => a - b);
}
function isBusy(spans: { start: number; end: number }[], start: number) {
  return spans.some(
    (span) => span.start < start + CALL_DURATION && span.end > start,
  );
}
async function ownClient(env: Env, actor: Actor) {
  const client = await env.DB.prepare(
    "SELECT id,coach_id FROM clients WHERE user_id=? AND status='active'",
  )
    .bind(actor.id)
    .first<AgendaClient>();
  if (!client)
    throw new HttpError(403, "Tu asesoría debe estar activa para reservar.");
  return client;
}
async function coachAccess(env: Env, actor: Actor, coachId: string) {
  if (actor.role === "coach" && actor.id === coachId) return;
  if (
    actor.role === "superadmin" &&
    (await env.DB.prepare("SELECT id FROM profiles WHERE id=? AND role='coach'")
      .bind(coachId)
      .first())
  )
    return;
  if (
    actor.role === "client" &&
    (await ownClient(env, actor)).coach_id === coachId
  )
    return;
  throw new HttpError(403, "No tienes acceso a esa agenda.");
}
async function scheduleFor(env: Env, coachId: string) {
  return env.DB.prepare(
    "SELECT windows,call_details FROM coach_schedules WHERE coach_id=?",
  )
    .bind(coachId)
    .first<Schedule>();
}
async function requireSlot(env: Env, coachId: string, start: number) {
  const schedule = await scheduleFor(env, coachId);
  if (
    !schedule ||
    !availableStarts(
      windowsSchema.parse(JSON.parse(schedule.windows)),
      Date.now(),
    ).includes(start)
  )
    throw new HttpError(
      409,
      "El horario ya no está disponible. Elige otro turno.",
      SLOT_UNAVAILABLE,
    );
  const connection = await env.DB.prepare(
    "SELECT calendar_id FROM google_calendar_connections WHERE coach_id=?",
  )
    .bind(coachId)
    .first<{ calendar_id: string }>();
  if (!connection || !googleConfigured(env))
    throw new HttpError(
      503,
      "El entrenador debe conectar Google Calendar para confirmar llamadas.",
    );
  return { ...schedule, calendarId: connection.calendar_id };
}
async function agendaView(
  env: Env,
  actor: Actor,
  requested?: string,
): Promise<AgendaData> {
  const client = actor.role === "client" ? await ownClient(env, actor) : null;
  const coaches =
    actor.role === "superadmin"
      ? (
          await env.DB.prepare(
            "SELECT id,full_name AS name FROM profiles WHERE role='coach' AND status='active' ORDER BY full_name",
          ).all<{ id: string; name: string }>()
        ).results
      : [];
  const coachId =
    client?.coach_id ||
    (actor.role === "coach" ? actor.id : requested || coaches[0]?.id) ||
    null;
  if (coachId) await coachAccess(env, actor, coachId);
  const read = client
    ? { field: "a.client_id", value: client.id }
    : { field: "a.coach_id", value: coachId };
  const [schedule, connection, meetings, contact] = await Promise.all([
    coachId ? scheduleFor(env, coachId) : null,
    coachId
      ? env.DB.prepare(
          "SELECT calendar_id FROM google_calendar_connections WHERE coach_id=?",
        )
          .bind(coachId)
          .first()
      : null,
    coachId
      ? env.DB.prepare(
          `SELECT a.id,a.start_at,a.target_at,a.call_details,a.status,a.reminder_status,
      c.full_name AS client_name,p.full_name AS coach_name FROM appointments a
      JOIN clients c ON c.id=a.client_id JOIN profiles p ON p.id=a.coach_id
      WHERE ${read.field}=? AND a.start_at>=? ORDER BY a.start_at LIMIT 150`,
        )
          .bind(read.value, Date.now() - 30 * DAY)
          .all<AppointmentView>()
      : null,
    client
      ? env.DB.prepare(
          "SELECT phone,whatsapp FROM reminder_contacts WHERE client_id=?",
        )
          .bind(client.id)
          .first<{ phone: string; whatsapp: number }>()
      : null,
  ]);
  return {
    coaches,
    coachId,
    canConnect: actor.role === "coach",
    configured: googleConfigured(env),
    connected: Boolean(connection),
    windows: schedule ? windowsSchema.parse(JSON.parse(schedule.windows)) : [],
    callDetails: schedule?.call_details || "",
    appointments: meetings?.results || [],
    ...(client
      ? {
          contact: {
            phone: contact?.phone || "",
            whatsapp: Boolean(contact?.whatsapp),
          },
        }
      : {}),
  };
}

export async function syncAppointment(env: Env, appointmentId: string) {
  const now = Date.now();
  const job = await env.DB.prepare(
    `UPDATE appointments SET sync_lease=? WHERE id=? AND sync_lease<=?
    AND status IN ('pending','moving','cancelling') RETURNING *`,
  )
    .bind(now + 60_000, appointmentId, now)
    .first<SyncJob>();
  if (!job) return;
  const start = job.target_at ?? job.start_at;
  try {
    const session = await googleSession(env, job.coach_id);
    const eventId = job.id.replaceAll("-", "");
    if (job.status === "cancelling") {
      await deleteGoogleEvent(session, job.calendar_id, eventId);
      await env.DB.prepare(
        "UPDATE appointments SET status='cancelled',sync_lease=0,reminder_status='skipped' WHERE id=?",
      )
        .bind(job.id)
        .run();
      return;
    }
    const existing = await readGoogleEvent(session, job.calendar_id, eventId);
    if (
      !existing?.start?.dateTime ||
      Date.parse(existing.start.dateTime) !== start ||
      existing.status === "cancelled"
    ) {
      const taken =
        start <= Date.now() ||
        isBusy(await googleBusy(session, start, start + CALL_DURATION), start);
      if (taken) {
        await env.DB.prepare(
          "UPDATE appointments SET status=?,target_at=NULL,sync_lease=0 WHERE id=?",
        )
          .bind(job.status === "moving" ? "confirmed" : "failed", job.id)
          .run();
        return "unavailable";
      }
      const client = await env.DB.prepare(
        "SELECT email FROM clients WHERE id=?",
      )
        .bind(job.client_id)
        .first<{ email: string }>();
      if (!client)
        throw new HttpError(404, "El asesorado ya no está disponible.");
      await writeGoogleEvent(
        session,
        job.calendar_id,
        eventId,
        start,
        client.email,
        job.call_details,
        Boolean(existing),
      );
    }
    await env.DB.prepare(
      `UPDATE appointments SET status='confirmed',start_at=?,target_at=NULL,sync_lease=0,
        revision=revision+?,reminder_at=?,reminder_started_at=0,reminder_status='pending',reminder_provider_id=NULL,reminder_lease=0 WHERE id=?`,
    )
      .bind(
        start,
        job.status === "moving" ? 1 : 0,
        Math.max(Date.now(), start - DAY),
        job.id,
      )
      .run();
  } catch {
    await env.DB.prepare(
      "UPDATE appointments SET sync_at=?,sync_lease=0 WHERE id=?",
    )
      .bind(Date.now() + 15 * 60_000, job.id)
      .run();
  }
}
export async function syncDueAppointments(env: Env) {
  const now = Date.now();
  const jobs = await env.DB.prepare(
    `SELECT id FROM appointments
    WHERE status IN ('pending','moving','cancelling') AND sync_at<=? AND sync_lease<=?
    ORDER BY sync_at LIMIT 5`,
  )
    .bind(now, now)
    .all<{ id: string }>();
  for (const job of jobs.results) await syncAppointment(env, job.id);
}

export async function agendaCommand(
  env: Env,
  actor: Actor,
  action: string,
  raw: unknown,
) {
  if (actor.status !== "active")
    throw new HttpError(403, "La cuenta está pausada.");
  if (action === "view") {
    const { coachId } = z.object({ coachId: id.optional() }).parse(raw);
    return agendaView(env, actor, coachId);
  }
  if (action === "google-start") return beginGoogle(env, actor);
  if (action === "google-finish") return finishGoogle(env, actor, raw);
  if (action === "set-hours") {
    const { coachId, windows, callDetails } = z
      .object({
        coachId: id,
        windows: windowsSchema,
        callDetails: z.string().trim().min(1).max(250),
      })
      .parse(raw);
    if (actor.role === "client")
      throw new HttpError(403, "No tienes permiso para cambiar los horarios.");
    await coachAccess(env, actor, coachId);
    await env.DB.prepare(
      `INSERT INTO coach_schedules VALUES(?,?,?) ON CONFLICT(coach_id)
      DO UPDATE SET windows=excluded.windows,call_details=excluded.call_details`,
    )
      .bind(coachId, JSON.stringify(windows), callDetails)
      .run();
    return null;
  }
  if (action === "set-contact") {
    if (actor.role !== "client")
      throw new HttpError(
        403,
        "El asesorado confirma su consentimiento desde su portal.",
      );
    const { phone, whatsapp } = z
      .object({
        phone: z
          .string()
          .trim()
          .regex(/^(?:\+[1-9][0-9]{7,14})?$/),
        whatsapp: z.boolean(),
      })
      .parse(raw);
    if (whatsapp && !phone)
      throw new HttpError(
        400,
        "Falta el número de WhatsApp con indicativo internacional.",
      );
    const client = await ownClient(env, actor);
    await env.DB.prepare(
      `INSERT INTO reminder_contacts VALUES(?,?,?) ON CONFLICT(client_id)
      DO UPDATE SET phone=excluded.phone,whatsapp=excluded.whatsapp`,
    )
      .bind(client.id, phone, whatsapp ? 1 : 0)
      .run();
    return null;
  }
  if (action === "slots") {
    const { coachId } = z.object({ coachId: id }).parse(raw);
    await coachAccess(env, actor, coachId);
    const now = Date.now();
    const schedule = await scheduleFor(env, coachId);
    const starts = schedule
      ? availableStarts(windowsSchema.parse(JSON.parse(schedule.windows)), now)
      : [];
    if (!starts.length) return { slots: [] };
    const [busy, holds] = await Promise.all([
      googleSession(env, coachId).then((session) =>
        googleBusy(session, now + LEAD, now + RANGE),
      ),
      env.DB.prepare(
        "SELECT start_at FROM appointment_slots WHERE coach_id=? AND start_at BETWEEN ? AND ?",
      )
        .bind(coachId, now + LEAD, now + RANGE)
        .all<{ start_at: number }>(),
    ]);
    const reserved = new Set(holds.results.map((row) => row.start_at));
    return {
      slots: starts.filter(
        (start) => !reserved.has(start) && !isBusy(busy, start),
      ),
    };
  }
  if (action === "book") {
    if (actor.role !== "client")
      throw new HttpError(
        403,
        "La reserva se hace desde el portal del asesorado.",
      );
    const { appointmentId, startAt } = z
      .object({ appointmentId: id, startAt: z.number().int() })
      .parse(raw);
    const client = await ownClient(env, actor);
    const existing = await env.DB.prepare(
      "SELECT client_id,start_at,status FROM appointments WHERE id=?",
    )
      .bind(appointmentId)
      .first<{
        client_id: string;
        start_at: number;
        status: AppointmentStatus;
      }>();
    if (existing) {
      if (existing.client_id !== client.id || existing.start_at !== startAt)
        throw new HttpError(409, "El identificador de la reserva ya se usó.");
      if (existing.status === "failed")
        throw new HttpError(409, "El horario ya no está disponible. Elige otro turno.", SLOT_UNAVAILABLE);
      return { status: existing.status };
    }
    const schedule = await requireSlot(env, client.coach_id, startAt);
    try {
      await env.DB.prepare(
        `INSERT INTO appointments(id,client_id,coach_id,start_at,call_details,status,calendar_id,sync_at)
        VALUES(?,?,?,?,?,'pending',?,?)`,
      )
        .bind(
          appointmentId,
          client.id,
          client.coach_id,
          startAt,
          schedule.call_details,
          schedule.calendarId,
          Date.now(),
        )
        .run();
    } catch (error) {
      if (String(error).includes("UNIQUE"))
        throw new HttpError(
          409,
          "El horario ya está reservado. Elige otro turno.",
          SLOT_UNAVAILABLE,
        );
      throw error;
    }
    if ((await syncAppointment(env, appointmentId)) === "unavailable")
      throw new HttpError(
        409,
        "Google Calendar indicó que el horario está ocupado. Elige otro turno.",
        SLOT_UNAVAILABLE,
      );
    return env.DB.prepare("SELECT status FROM appointments WHERE id=?")
      .bind(appointmentId)
      .first<{ status: AppointmentStatus }>();
  }
  if (action === "move" || action === "cancel") {
    const { appointmentId, startAt } = z
      .object({ appointmentId: id, startAt: z.number().int().optional() })
      .parse(raw);
    const permitted = clientScope(actor);
    const row = await env.DB.prepare(
      `SELECT a.coach_id,a.start_at,a.status FROM appointments a
      JOIN clients c ON c.id=a.client_id WHERE a.id=? AND (${permitted.sql})`,
    )
      .bind(appointmentId, ...permitted.params)
      .first<SyncJob>();
    if (!row) throw new HttpError(404, "No tienes acceso a esa cita.");
    if (row.status === "cancelled" && action === "cancel")
      return { status: row.status };
    if (row.start_at <= Date.now())
      throw new HttpError(409, "La cita ya comenzó.");
    if (startAt !== undefined && action === "move")
      await requireSlot(env, row.coach_id, startAt);
    if (
      action === "move" &&
      (startAt === undefined || startAt === row.start_at)
    )
      throw new HttpError(400, "Elige un horario nuevo para la llamada.");
    const now = Date.now();
    try {
      const updated = await env.DB.prepare(
        `UPDATE appointments SET status=?,target_at=?,sync_at=?,sync_lease=0
        WHERE id=? AND sync_lease<=? AND reminder_lease<=? AND
        (status='confirmed' OR (?='cancel' AND status='pending')) RETURNING id`,
      )
        .bind(
          action === "move" ? "moving" : "cancelling",
          startAt ?? null,
          now,
          appointmentId,
          now,
          now,
          action,
        )
        .first();
      if (!updated)
        throw new HttpError(
          409,
          "La cita está procesando un cambio. Actualiza la agenda.",
        );
    } catch (error) {
      if (String(error).includes("UNIQUE"))
        throw new HttpError(
          409,
          "El horario ya está reservado. Elige otro turno.",
          SLOT_UNAVAILABLE,
        );
      throw error;
    }
    if ((await syncAppointment(env, appointmentId)) === "unavailable")
      throw new HttpError(
        409,
        "Google Calendar indicó que el nuevo horario está ocupado. Conservamos tu cita anterior.",
        SLOT_UNAVAILABLE,
      );
    return env.DB.prepare("SELECT status FROM appointments WHERE id=?")
      .bind(appointmentId)
      .first<{ status: AppointmentStatus }>();
  }
  throw new HttpError(404, "No existe esta operación de agenda.");
}
