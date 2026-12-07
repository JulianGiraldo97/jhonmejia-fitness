import { z } from "zod";
import { PHOTO_BYTES } from "../../src/lib/coaching";
import { scope } from "./policies";
import { rowById } from "./database";
import { boundedBody, HttpError, id, jsonBody, type Actor } from "./security";

const pathSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((s) => !s.includes("..") && !s.startsWith("/") && !s.includes("\\"));

export function validateWebp(body: Uint8Array) {
  if (body.length < 26 || body.length > PHOTO_BYTES) return false;
  const decoder = new TextDecoder();
  const tag = (offset: number) => decoder.decode(body.subarray(offset, offset + 4));
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  if (tag(0) !== "RIFF" || tag(8) !== "WEBP" || view.getUint32(4, true) !== body.length - 8) return false;
  let pixels = false;
  for (let offset = 12; offset < body.length;) {
    if (offset + 8 > body.length) return false;
    const chunk = tag(offset), size = view.getUint32(offset + 4, true), start = offset + 8;
    const next = start + size + (size % 2);
    if (next > body.length || !["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"].includes(chunk)) return false;
    if (chunk === "ICCP" && size > 65_536) return false;
    if (chunk === "VP8 " || chunk === "VP8L") {
      if (pixels) return false;
      pixels = true;
      let width: number, height: number;
      if (chunk === "VP8 ") {
        if (size < 10 || body[start + 3] !== 157 || body[start + 4] !== 1 || body[start + 5] !== 42) return false;
        width = view.getUint16(start + 6, true) & 16383;
        height = view.getUint16(start + 8, true) & 16383;
      } else {
        if (size < 5 || body[start] !== 47) return false;
        const bits = view.getUint32(start + 1, true);
        width = (bits & 16383) + 1;
        height = ((bits >>> 14) & 16383) + 1;
      }
      if (!width || !height || width > 1600 || height > 1600) return false;
    } else if (chunk === "VP8X" && (size !== 10 || (body[start] & ~0x30) !== 0)) return false;
    offset = next;
  }
  return pixels;
}

export async function putPrivateObject(
  env: Env, path: string, bytes: number, body: Uint8Array | ReadableStream, httpMetadata?: R2HTTPMetadata,
) {
  const limit = Number(env.R2_MAX_BYTES ?? 1_900_000_000);
  const existing = Number(env.R2_EXISTING_BYTES ?? 0);
  const allowed = Number.isSafeInteger(limit) && Number.isSafeInteger(existing) && existing >= 0 ? limit - existing : 0;
  const slot = await env.DB.prepare(`INSERT OR IGNORE INTO r2_objects(path,bytes)
    SELECT ?,? FROM r2_budget WHERE id=1 AND used_bytes+?<=? RETURNING path`)
    .bind(path, bytes, bytes, allowed).first();
  if (!slot) throw new HttpError(409, "El archivo ya existe o se alcanzó el límite de almacenamiento.");
  try {
    const saved = await env.FILES.put(path, body, { httpMetadata, onlyIf: { etagDoesNotMatch: "*" } });
    if (!saved) throw new HttpError(409, "El archivo ya existe.");
  } catch (error) {
    // Keep the reservation when R2's outcome is uncertain.
    if (error instanceof HttpError || (await env.FILES.head(path)) === null)
      await env.DB.prepare("DELETE FROM r2_objects WHERE path=?").bind(path).run();
    throw error;
  }
}

export async function removePrivateObject(env: Env, path: string) {
  await env.FILES.delete(path);
  await env.DB.prepare("DELETE FROM r2_objects WHERE path=?").bind(path).run();
}
async function pathAccess(
  env: Env,
  actor: Actor,
  path: string,
  existing = false,
) {
  const prefix = path.split("/");
  const library = prefix[0] === "library";
  const table = library ? "library_items" : "clients";
  const id = library ? prefix[1] : prefix[0];
  const p = scope(table, actor, "t");
  const owner = await env.DB.prepare(
    `SELECT id FROM ${table} t WHERE t.id=? AND (${p.sql})`,
  )
    .bind(id, ...p.params)
    .first();
  if (!owner || (library && actor.role === "client" && !existing))
    throw new HttpError(403, "No tienes acceso al archivo.");
  if (existing) {
    const fileScope = scope("files", actor);
    const metadata = await env.DB.prepare(
      `SELECT id FROM files t WHERE path=? AND (${fileScope.sql})`,
    )
      .bind(path, ...fileScope.params)
      .first();
    if (!metadata) throw new HttpError(404, "Archivo no disponible.");
  }
}
async function signingKey(env: Env) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.FILE_SIGNING_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

export async function download(request: Request, env: Env) {
  const url = new URL(request.url);
  const path = pathSchema.parse(url.searchParams.get("path"));
  const expires = z.coerce
    .number()
    .int()
    .parse(url.searchParams.get("expires"));
  const signature = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .parse(url.searchParams.get("signature"));
  if (expires < Date.now() || expires > Date.now() + 301000)
    throw new HttpError(403, "El enlace ha caducado.");
  const valid = await crypto.subtle.verify(
    "HMAC",
    await signingKey(env),
    Uint8Array.from(signature.match(/.{2}/g)!, (s) => parseInt(s, 16)),
    new TextEncoder().encode(`${path}\n${expires}`),
  );
  if (!valid) throw new HttpError(403, "El enlace no es válido.");
  const object = await env.FILES.get(path);
  if (!object) throw new HttpError(404, "Archivo no disponible.");
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  object.writeHttpMetadata(headers);
  headers.set(
    "content-type",
    object.httpMetadata?.contentType || "application/octet-stream",
  );
  return new Response(object.body, { headers });
}
export async function storageCommand(
  request: Request,
  env: Env,
  actor: Actor,
  name: string,
  privileged: boolean,
) {
  if (name === "upload") {
    const path = pathSchema.parse(
      new URL(request.url).searchParams.get("path"),
    );
    await pathAccess(env, actor, path);
    const body = await boundedBody(request, 3 * 1024 * 1024);
    if (!body.length) throw new HttpError(400, "El archivo está vacío.");
    const type = request.headers.get("content-type") || "";
    const pdf =
      type === "application/pdf" &&
      new TextDecoder().decode(body.subarray(0, 5)) === "%PDF-";
    const webp =
      type === "image/webp" &&
      validateWebp(body);
    if (!pdf && !webp)
      throw new HttpError(
        400,
        "Solo se admiten PDF y fotos procesadas por la aplicación.",
      );
    await putPrivateObject(env, path, body.byteLength, body, { contentType: type });
    return { path };
  }
  const raw = await jsonBody(request);
  if (name === "plan-pdf") {
    const { path } = z.object({ path: pathSchema }).parse(raw);
    if (actor.role === "client") throw new HttpError(403, "Solo el equipo puede preparar el documento.");
    await pathAccess(env, actor, path, true);
    const object = await env.FILES.get(path);
    if (!object || object.httpMetadata?.contentType !== "application/pdf") throw new HttpError(404, "Archivo PDF no disponible.");
    return new Response(object.body, { headers: { "content-type": "application/pdf", "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  }
  if (name === "sign") {
    const { path, expires } = z
      .object({ path: pathSchema, expires: z.number().int().min(1).max(300) })
      .parse(raw);
    await pathAccess(env, actor, path, true);
    const expiration = Date.now() + expires * 1000;
    const signature = toHex(
      await crypto.subtle.sign(
        "HMAC",
        await signingKey(env),
        new TextEncoder().encode(`${path}\n${expiration}`),
      ),
    );
    const url = new URL("/files/download", request.url);
    url.searchParams.set("path", path);
    url.searchParams.set("expires", String(expiration));
    url.searchParams.set("signature", signature);
    return { signedUrl: url.toString() };
  }
  if (name === "copy") {
    const { source, destination } = z
      .object({ source: pathSchema, destination: pathSchema })
      .parse(raw);
    await pathAccess(env, actor, source, true);
    await pathAccess(env, actor, destination);
    if (actor.role === "client")
      throw new HttpError(
        403,
        "Solo Jhon puede copiar documentos de los planes.",
      );
    const object = await env.FILES.get(source);
    if (!object) throw new HttpError(404, "Archivo no disponible.");
    await putPrivateObject(env, destination, object.size, object.body, object.httpMetadata);
    return { path: destination };
  }
  if (name === "remove-receipt") {
    const { fileId } = z.object({ fileId: id }).parse(raw);
    const file = await rowById(env, "files", fileId, actor);
    if (!file || file.kind !== "receipt" || (actor.role === "client" && file.uploaded_by !== actor.id))
      throw new HttpError(403, "No puedes retirar ese comprobante.");
    const claimed = await env.DB.prepare(
      `INSERT INTO payment_receipt_state(file_id,state)
       SELECT f.id,'removing' FROM files f JOIN payments p ON p.id=f.payment_id
       WHERE f.id=? AND f.kind='receipt' AND p.status<>'paid'
       ON CONFLICT(file_id) DO UPDATE SET state='removing'
       WHERE payment_receipt_state.state='removing' RETURNING file_id`,
    ).bind(fileId).first();
    if (!claimed)
      throw new HttpError(409, "El comprobante aprobado se conserva en el historial.");
    // Keep the claim if R2 fails. Retrying the same removal is safe.
    await removePrivateObject(env, String(file.path));
    await env.DB.prepare("DELETE FROM files WHERE id=?").bind(fileId).run();
    return {};
  }
  if (name === "remove") {
    const { paths } = z
      .object({ paths: z.array(pathSchema).min(1).max(1000) })
      .parse(raw);
    for (const path of paths) {
      await pathAccess(env, actor, path);
      const record = await env.DB.prepare(
        "SELECT kind,uploaded_by FROM files WHERE path=?",
      )
        .bind(path)
        .first<{ kind: string; uploaded_by: string }>();
      if (record && actor.role === "client" && record.uploaded_by !== actor.id)
        throw new HttpError(403, "No puedes eliminar ese archivo.");
      if (record?.kind === "receipt" && !(privileged && actor.role !== "client"))
        throw new HttpError(403, "Los comprobantes se gestionan desde Pagos.");
    }
    for (const path of new Set(paths)) await removePrivateObject(env, path);
    return {};
  }
  throw new HttpError(404, "No existe esta operación.");
}
