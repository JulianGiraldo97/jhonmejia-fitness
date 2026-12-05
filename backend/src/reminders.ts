import { COACH_TIMEZONE, type ReminderStatus } from "../../src/lib/coaching";

const interval = 15 * 60_000;
const messagesUrl = "https://api.textmeflow.eu/v1/messages";
type Reminder = {
  id: string;
  revision: number;
  start_at: number;
  reminder_status: ReminderStatus;
  reminder_provider_id: string | null;
  reminder_started_at: number;
  phone: string | null;
  whatsapp: number;
  email: string;
  active: number;
};

function copy(start: number) {
  const time = new Intl.DateTimeFormat("es-CO", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: COACH_TIMEZONE,
  }).format(start);
  return `Te recordamos tu llamada con Jhon el ${time}, hora de Bogotá. Entra en tu portal y abre Agenda para ver los detalles.`;
}
async function reserveWhatsApp(env: Env, now: number) {
  return env.DB.prepare(
    `INSERT INTO whatsapp_reminder_usage(month,used) VALUES(?,1)
    ON CONFLICT(month) DO UPDATE SET used=used+1 WHERE used<50 RETURNING used`,
  )
    .bind(new Date(now).toISOString().slice(0, 7))
    .first();
}
async function sendEmail(
  env: Env,
  row: Reminder,
  now: number,
  text: string,
): Promise<ReminderStatus> {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) return "failed";
  const reserved = await env.DB.prepare(
    `INSERT INTO email_reminder_usage(day,used) VALUES(?,1)
    ON CONFLICT(day) DO UPDATE SET used=used+1 WHERE used<80 RETURNING used`,
  )
    .bind(new Date(now).toISOString().slice(0, 10))
    .first();
  if (!reserved) return "failed";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.EMAIL_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `fitness-appointment-${row.id}-${row.revision}`,
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [row.email],
        subject: "Tu llamada con Jhon Fitness Coach",
        text,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return "email";
    return response.status === 429 || response.status >= 500
      ? "sending"
      : "failed";
  } catch {
    return "sending";
  }
}
async function sendWhatsApp(env: Env, to: string, text: string) {
  try {
    const response = await fetch(messagesUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.TEXTMEFLOW_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ to, text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const result = await response.json<{ message_id?: string }>();
    return typeof result.message_id === "string" &&
      result.message_id.length <= 128
      ? result.message_id
      : null;
  } catch {
    return null;
  }
}
async function whatsappStatus(env: Env, providerId: string) {
  try {
    const response = await fetch(
      `${messagesUrl}/${encodeURIComponent(providerId)}`,
      {
        headers: { Authorization: `Bearer ${env.TEXTMEFLOW_API_KEY}` },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (
      response.status === 404 ||
      response.status === 401 ||
      response.status === 403
    )
      return "failed";
    return response.ok
      ? (await response.json<{ status?: string }>()).status
      : undefined;
  } catch {
    return undefined;
  }
}
async function processReminder(env: Env, row: Reminder) {
  const now = Date.now();
  const claimed = await env.DB.prepare(
    `UPDATE appointments SET reminder_lease=?,
       reminder_started_at=CASE WHEN reminder_started_at=0 THEN ? ELSE reminder_started_at END,
       reminder_status=CASE WHEN reminder_status='pending' THEN 'sending' ELSE reminder_status END
     WHERE id=? AND revision=? AND status='confirmed' AND reminder_status=? AND reminder_at<=? AND reminder_lease<=?
     RETURNING id`,
  )
    .bind(
      now + 60_000,
      now,
      row.id,
      row.revision,
      row.reminder_status,
      now,
      now,
    )
    .first();
  if (!claimed) return;
  let status: ReminderStatus = "skipped";
  let providerId: string | null = null;
  if (row.active && row.start_at > now) {
    const text = copy(row.start_at);
    const started = row.reminder_started_at || now;
    if (
      row.reminder_status === "pending" &&
      row.whatsapp &&
      row.phone &&
      env.TEXTMEFLOW_API_KEY &&
      (await reserveWhatsApp(env, now))
    ) {
      providerId = await sendWhatsApp(env, row.phone, text);
    } else if (row.reminder_status === "queued" && row.reminder_provider_id) {
      const sent = await whatsappStatus(env, row.reminder_provider_id);
      if (sent === "delivered" || sent === "read" || sent === "sent")
        status = "whatsapp";
      else if (
        sent !== "failed" &&
        now < started + 60 * 60_000 &&
        row.start_at > now + interval
      )
        providerId = row.reminder_provider_id;
    }
    if (providerId) status = "queued";
    else if (status !== "whatsapp")
      status = await sendEmail(env, row, now, text);
    if (
      status === "sending" &&
      (now > started + 2 * 60 * 60_000 || row.start_at <= now + interval)
    )
      status = "failed";
  }
  await env.DB.prepare(
    `UPDATE appointments SET reminder_status=?,reminder_provider_id=?,reminder_lease=0,reminder_at=?
    WHERE id=? AND revision=? AND status='confirmed'`,
  )
    .bind(status, providerId, now + interval, row.id, row.revision)
    .run();
}
export async function sendDueReminders(env: Env) {
  const now = Date.now();
  const rows = await env.DB.prepare(
    `SELECT a.id,a.revision,a.start_at,a.reminder_status,a.reminder_provider_id,
      a.reminder_started_at,rc.phone,coalesce(rc.whatsapp,0) AS whatsapp,c.email,
      (c.status='active' AND p.status='active') AS active
    FROM appointments a JOIN clients c ON c.id=a.client_id JOIN profiles p ON p.id=c.user_id
    LEFT JOIN reminder_contacts rc ON rc.client_id=c.id
    WHERE a.status='confirmed' AND a.reminder_status IN ('pending','queued','sending')
      AND a.reminder_at<=? AND a.reminder_lease<=? ORDER BY a.reminder_at LIMIT 8`,
  )
    .bind(now, now)
    .all<Reminder>();
  for (const row of rows.results) await processReminder(env, row);
}
