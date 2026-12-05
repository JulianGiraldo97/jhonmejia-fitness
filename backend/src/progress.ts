import { z } from "zod";
import {
  COACH_TIMEZONE,
  PHOTO_BYTES,
  type ProgressEntry,
} from "../../src/lib/coaching";
import { dayInZone } from "../../src/lib/domain";
import { rowById } from "./database";
import { boundedBody, HttpError, id, type Actor } from "./security";
import { putPrivateObject, removePrivateObject, validateWebp } from "./storage";

async function requireClient(env: Env, actor: Actor, clientId: string) {
  if (!(await rowById(env, "clients", clientId, actor)))
    throw new HttpError(403, "No tienes acceso al asesorado.");
}
export async function progressCommand(
  env: Env,
  actor: Actor,
  action: string,
  raw: unknown,
) {
  if (action === "list") {
    const { clientId } = z.object({ clientId: id }).parse(raw);
    await requireClient(env, actor, clientId);
    const entries = await env.DB.prepare(
      "SELECT month,day,weight,waist,chest,hip,results FROM monthly_progress WHERE client_id=? ORDER BY month DESC LIMIT 120",
    )
      .bind(clientId)
      .all<ProgressEntry>();
    return entries.results;
  }
  if (action === "save") {
    const measure = z.number().positive().max(500).nullable();
    const input = z
      .object({
        clientId: id,
        weight: z.number().positive().lt(600),
        waist: measure,
        chest: measure,
        hip: measure,
        results: z.string().trim().max(2000),
      })
      .parse(raw);
    await requireClient(env, actor, input.clientId);
    const day = dayInZone(COACH_TIMEZONE);
    await env.DB.prepare(
      `INSERT INTO monthly_progress(client_id,month,day,weight,waist,chest,hip,results,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(client_id,month) DO UPDATE SET
      day=excluded.day,weight=excluded.weight,waist=excluded.waist,chest=excluded.chest,hip=excluded.hip,
      results=excluded.results,updated_at=excluded.updated_at`,
    )
      .bind(
        input.clientId,
        day.slice(0, 7),
        day,
        input.weight,
        input.waist,
        input.chest,
        input.hip,
        input.results,
        new Date().toISOString(),
      )
      .run();
    return null;
  }
  throw new HttpError(404, "No existe esta operación de progreso.");
}
export async function monthlyPhoto(request: Request, env: Env, actor: Actor) {
  const query = new URL(request.url).searchParams;
  const clientId = id.parse(query.get("clientId"));
  const pose = z.enum(["front", "side", "back"]).parse(query.get("pose"));
  await requireClient(env, actor, clientId);
  const day = dayInZone(COACH_TIMEZONE),
    month = day.slice(0, 7);
  const record = await env.DB.prepare(
    "SELECT 1 FROM monthly_progress WHERE client_id=? AND month=?",
  )
    .bind(clientId, month)
    .first();
  if (!record)
    throw new HttpError(
      400,
      "Guarda los datos de este mes antes de subir una foto.",
    );
  const body = await boundedBody(request, PHOTO_BYTES);
  if (
    request.headers.get("content-type") !== "image/webp" ||
    !validateWebp(body)
  )
    throw new HttpError(
      400,
      "La foto debe estar optimizada en WebP con un peso máximo de 350 KiB.",
    );
  const fileId = crypto.randomUUID(),
    path = `${clientId}/${fileId}.webp`;
  await putPrivateObject(env, path, body.byteLength, body, {
    contentType: "image/webp",
  });
  let previous: string | undefined;
  try {
    const [old] = await env.DB.batch<{ path: string }>([
      env.DB.prepare(
        "SELECT path FROM files WHERE client_id=? AND progress_month=? AND pose=? AND kind='photo'",
      ).bind(clientId, month, pose),
      env.DB.prepare(
        `INSERT INTO files(id,client_id,uploaded_by,path,name,kind,pose,day,progress_month)
        VALUES(?,?,?,?,?,'photo',?,?,?) ON CONFLICT(client_id,progress_month,pose)
        WHERE kind='photo' AND progress_month IS NOT NULL DO UPDATE SET
        id=excluded.id,path=excluded.path,uploaded_by=excluded.uploaded_by,day=excluded.day,created_at=excluded.created_at`,
      ).bind(
        fileId,
        clientId,
        actor.id,
        path,
        "Foto de progreso",
        pose,
        day,
        month,
      ),
    ]);
    previous = old.results[0]?.path;
  } catch (error) {
    await removePrivateObject(env, path);
    throw error;
  }
  if (previous) {
    try {
      await removePrivateObject(env, previous);
    } catch {
      console.warn(JSON.stringify({ event: "progress_photo_cleanup_pending" }));
    }
  }
  return { id: fileId };
}
