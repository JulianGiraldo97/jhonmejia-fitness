import { z } from "zod";
import { canonicalJson } from "../../src/lib/backend/protocol";
import {
  activityRegistrationMessage,
  dayInZone,
  workoutSetsSchema,
  type WorkoutData,
} from "../../src/lib/domain";
import { rowById } from "./database";
import { HttpError, id, now, type Actor } from "./security";

const workoutSchema = z.object({
  client_id: id,
  plan_id: id,
  day: z.iso.date(),
  completed: z.boolean(),
  changes: z.object({
    notes: z.object({
      before: z.string().max(5000),
      value: z.string().trim().max(5000),
    }).optional(),
    sets: z.object({ before: workoutSetsSchema, value: workoutSetsSchema }).optional(),
  }),
});

export async function saveWorkoutProgress(env: Env, actor: Actor, raw: unknown) {
  const { client_id, plan_id, day, completed, changes } = workoutSchema.parse(raw);
  const plan = await rowById(env, "plans", plan_id, actor);
  if (!plan || plan.client_id !== client_id)
    throw new HttpError(403, "No tienes acceso a este plan.");
  if (
    plan.kind !== "training" ||
    day < String(plan.starts_on) ||
    day > String(plan.ends_on) ||
    (plan.superseded_on && day >= String(plan.superseded_on))
  )
    throw new HttpError(400, "El plan no está activo para esta fecha.");
  if (day > dayInZone(actor.timezone))
    throw new HttpError(400, activityRegistrationMessage(day));

  const { notes, sets } = changes;
  const setsBefore = sets && canonicalJson(sets.before);
  const setsAfter = sets && canonicalJson(sets.value);
  const patch: Partial<WorkoutData> = {};
  if (notes && notes.before !== notes.value) patch.notes = notes.value;
  if (sets && setsBefore !== setsAfter) patch.sets = sets.value;

  // Retry when another write changes the row between reading and applying the patch.
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await env.DB.prepare(
      "SELECT id,data FROM activity_logs WHERE client_id=? AND plan_id=? AND day=? AND kind='workout' AND item_key='session'",
    )
      .bind(client_id, plan_id, day)
      .first<{ id: string; data: string }>();
    const saved: Partial<WorkoutData> = row ? JSON.parse(row.data) : {};
    const savedNotes = saved?.notes ?? "";
    const savedSets = saved?.sets ?? [];
    const savedSetsJson = patch.sets && canonicalJson(savedSets);
    if (
      (patch.notes !== undefined && savedNotes !== notes?.before && savedNotes !== patch.notes) ||
      (patch.sets && savedSetsJson !== setsBefore && savedSetsJson !== setsAfter)
    )
      throw new HttpError(409, "La sesión cambió en otra pestaña. Tu borrador sigue en pantalla.");

    const data = JSON.stringify({ ...saved, notes: savedNotes, sets: savedSets, ...patch });
    const write = row
      ? env.DB.prepare(
          "UPDATE activity_logs SET completed=MAX(completed,?),data=?,updated_at=? WHERE id=? AND data=? RETURNING id",
        ).bind(Number(completed), data, now(), row.id, row.data)
      : env.DB.prepare(
          `INSERT INTO activity_logs(client_id,plan_id,day,kind,item_key,completed,data,updated_at)
           VALUES(?,?,?,'workout','session',?,?,?)
           ON CONFLICT(client_id,plan_id,day,kind,item_key) DO NOTHING RETURNING id`,
        ).bind(client_id, plan_id, day, Number(completed), data, now());
    const savedRow = await write.first<{ id: string }>();
    if (savedRow) return savedRow.id;
  }
  throw new HttpError(409, "La sesión recibió varios cambios a la vez. Tu borrador sigue en pantalla.");
}
