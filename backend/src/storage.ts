import { z } from "zod";
import { scope } from "./policies";
import { boundedBody, HttpError, jsonBody, type Actor } from "./security";

const pathSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((s) => !s.includes("..") && !s.startsWith("/") && !s.includes("\\"));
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
      new TextDecoder().decode(body.subarray(0, 4)) === "RIFF" &&
      new TextDecoder().decode(body.subarray(8, 12)) === "WEBP";
    if (!pdf && !webp)
      throw new HttpError(
        400,
        "Solo se admiten PDF y fotos procesadas por la aplicación.",
      );
    if (await env.FILES.head(path))
      throw new HttpError(409, "El archivo ya existe.");
    await env.FILES.put(path, body, { httpMetadata: { contentType: type } });
    return { path };
  }
  const raw = await jsonBody(request);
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
    if (await env.FILES.head(destination))
      throw new HttpError(409, "El archivo ya existe.");
    await env.FILES.put(destination, object.body, {
      httpMetadata: object.httpMetadata,
    });
    return { path: destination };
  }
  if (name === "remove") {
    const { paths } = z
      .object({ paths: z.array(pathSchema).min(1).max(1000) })
      .parse(raw);
    for (const path of paths) {
      await pathAccess(env, actor, path);
      const record = await env.DB.prepare(
        "SELECT uploaded_by FROM files WHERE path=?",
      )
        .bind(path)
        .first<{ uploaded_by: string }>();
      if (record && actor.role === "client" && record.uploaded_by !== actor.id)
        throw new HttpError(403, "No puedes eliminar ese archivo.");
    }
    await env.FILES.delete(paths);
    return {};
  }
  throw new HttpError(404, "No existe esta operación.");
}
