import { z } from "zod";
import { planDataSchema } from "../../src/lib/domain";
import { rowById } from "./database";
import { HttpError, id, staff, type Actor } from "./security";
import { saveWorkoutProgress } from "./workouts";

const date = z.iso.date();
export async function command(
  env: Env,
  actor: Actor,
  name: string,
  raw: unknown,
  privileged: boolean,
) {
  if (name === "save_workout_progress")
    return saveWorkoutProgress(env, actor, raw);
  if (name === "assign_plan") {
    staff(actor);
    const p = z
      .object({
        p_client_id: id,
        p_kind: z.enum(["training", "nutrition"]),
        p_title: z.string().min(1).max(150),
        p_start: date,
        p_end: date,
        p_data: planDataSchema,
        p_template_id: id.nullish(),
        p_replaces_id: id.nullish(),
      })
      .parse(raw);
    if (p.p_end < p.p_start)
      throw new HttpError(400, "Las fechas no son válidas.");
    const client = await rowById(env, "clients", p.p_client_id, actor);
    if (!client) throw new HttpError(403, "No tienes acceso al asesorado.");
    if (p.p_template_id) {
      const template = await rowById(
        env,
        "library_items",
        p.p_template_id,
        actor,
      );
      if (
        !template ||
        template.kind !== `${p.p_kind}_template` ||
        template.coach_id !== client.coach_id
      )
        throw new HttpError(400, "La plantilla no corresponde al entrenador.");
    }
    if (p.p_replaces_id) {
      const previous = await rowById(env, "plans", p.p_replaces_id, actor);
      if (
        !previous ||
        previous.client_id !== p.p_client_id ||
        previous.kind !== p.p_kind ||
        String(previous.starts_on) > p.p_start
      )
        throw new HttpError(400, "La revisión no corresponde al plan.");
    }
    const planId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE plans SET active=0,superseded_on=? WHERE client_id=? AND kind=? AND active=1 AND starts_on<=? AND ends_on>=?",
      ).bind(p.p_start, p.p_client_id, p.p_kind, p.p_end, p.p_start),
      env.DB.prepare(
        "INSERT INTO plans(id,client_id,coach_id,kind,title,starts_on,ends_on,data,template_id,replaces_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
      ).bind(
        planId,
        p.p_client_id,
        client.coach_id,
        p.p_kind,
        p.p_title,
        p.p_start,
        p.p_end,
        JSON.stringify(p.p_data),
        p.p_template_id || null,
        p.p_replaces_id || null,
      ),
    ]);
    return planId;
  }
  if (name === "reserve_ai_message") {
    const p = z
      .object({
        p_client_id: id,
        p_request_id: id,
        p_content: z.string().trim().min(1).max(3000),
      })
      .parse(raw);
    const client = await rowById(env, "clients", p.p_client_id, actor);
    if (actor.role !== "client" || !client || client.user_id !== actor.id)
      throw new HttpError(403, "No tienes acceso al asistente.");
    if (
      await env.DB.prepare("SELECT id FROM ai_messages WHERE id=?")
        .bind(p.p_request_id)
        .first()
    )
      throw new HttpError(409, "Duplicate request");
    const current = Date.now(),
      day = new Date(current).toISOString().slice(0, 10);
    const quota = await env.DB.prepare(
      "SELECT day,used,pending_until FROM ai_reservations WHERE client_id=?",
    )
      .bind(p.p_client_id)
      .first<{ day: string; used: number; pending_until: number }>();
    const settings = await env.DB.prepare(
      "SELECT ai_daily_limit FROM app_settings WHERE id=1",
    ).first<{ ai_daily_limit: number }>();
    if (
      !settings ||
      (quota?.day === day && quota.used >= Math.min(settings.ai_daily_limit, 3)) ||
      settings.ai_daily_limit === 0
    )
      throw new HttpError(429, "Alcanzaste tu límite de consultas de hoy. Puedes escribirle a Jhon.");
    if (quota && quota.pending_until > current)
      throw new HttpError(429, "Ya hay una consulta en curso. Espera un momento.");
    let reservation: D1Result[];
    try {
      reservation = await env.DB.batch([
      env.DB.prepare(
        "INSERT OR IGNORE INTO ai_reservations(client_id,day,used,pending_until,request_id) VALUES(?,?,0,0,'')",
      ).bind(p.p_client_id, day),
      env.DB.prepare(
        "UPDATE ai_reservations SET used=CASE WHEN day<>? THEN 1 ELSE used+1 END,day=?,pending_until=?,request_id=? WHERE client_id=? AND pending_until<=? AND (day<>? OR used<(SELECT min(ai_daily_limit,3) FROM app_settings WHERE id=1)) AND (SELECT ai_daily_limit FROM app_settings WHERE id=1)>0",
      ).bind(
        day,
        day,
        current + 120000,
        p.p_request_id,
        p.p_client_id,
        current,
        day,
      ),
      env.DB.prepare(
        "INSERT OR IGNORE INTO ai_conversations(id,client_id) VALUES(?,?)",
      ).bind(crypto.randomUUID(), p.p_client_id),
      env.DB.prepare(
        "INSERT INTO ai_messages(id,conversation_id,role,content,status) SELECT ?,id,'user',?,'pending' FROM ai_conversations WHERE client_id=? AND EXISTS(SELECT 1 FROM ai_reservations WHERE client_id=? AND request_id=?)",
      ).bind(p.p_request_id, p.p_content, p.p_client_id, p.p_client_id, p.p_request_id),
      ]);
    } catch (error) {
      if (String(error).includes("AI global daily limit")) throw new HttpError(429, "El asistente alcanzó su límite de hoy. Puedes escribirle a Jhon.");
      if (String(error).includes("UNIQUE constraint failed: ai_messages.id")) throw new HttpError(409, "Esta consulta ya fue recibida.");
      throw error;
    }
    if (!reservation[1].meta.changes) throw new HttpError(429, "Ya hay una respuesta en curso o alcanzaste el límite de hoy.");
    const conversation = await env.DB.prepare(
      "SELECT id FROM ai_conversations WHERE client_id=?",
    )
      .bind(p.p_client_id)
      .first<{ id: string }>();
    return conversation!.id;
  }
  if (name === "finish_ai_message") {
    if (!privileged)
      throw new HttpError(403, "La respuesta se guarda desde el servidor.");
    const p = z
      .object({
        p_request_id: id,
        p_conversation_id: id,
        p_assistant_id: id,
        p_content: z.string().max(40000),
        p_tokens: z.number().int().min(0).max(1000000),
        p_scope_version: z.string().max(300).nullable().default(null),
      })
      .parse(raw);
    const conversation = await rowById(
      env,
      "ai_conversations",
      p.p_conversation_id,
      actor,
    );
    const request = await rowById(env, "ai_messages", p.p_request_id, actor);
    if (
      !conversation ||
      !request ||
      request.role !== "user" ||
      request.conversation_id !== p.p_conversation_id
    )
      throw new HttpError(403, "No tienes acceso a esta conversación.");
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE ai_messages SET status='complete',scope_version=? WHERE id=? AND conversation_id=?",
      ).bind(p.p_scope_version, p.p_request_id, p.p_conversation_id),
      env.DB.prepare(
        "INSERT OR IGNORE INTO ai_messages(id,conversation_id,role,content,tokens,scope_version) VALUES(?,?,'assistant',?,?,?)",
      ).bind(p.p_assistant_id, p.p_conversation_id, p.p_content, p.p_tokens, p.p_scope_version),
      env.DB.prepare(
        "UPDATE ai_reservations SET pending_until=0 WHERE client_id=? AND request_id=?",
      ).bind(conversation.client_id, p.p_request_id),
    ]);
    return null;
  }
  throw new HttpError(404, "No existe esta operación.");
}
