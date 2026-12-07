import { z } from "zod";
import type { Query, Filter } from "../../src/lib/backend/protocol";
import { scope, allowedColumns, requireColumns } from "./policies";
import { tables, jsonColumns, booleanColumns, type Table } from "./tables";
import { HttpError, type Actor, type RecordData } from "./security";
type D1Value = string | number | null;

const querySchema = z.object({
  table: z.enum(tables),
  operation: z.enum(["select", "insert", "update", "delete", "upsert"]),
  columns: z.string().max(1500),
  filters: z
    .array(
      z.object({
        column: z.string().regex(/^[a-z_]+$/),
        op: z.enum([
          "eq",
          "neq",
          "in",
          "is",
          "gte",
          "lte",
          "gt",
          "lt",
          "not.is",
        ]),
        value: z.unknown(),
      }),
    )
    .max(30),
  or: z.string().max(2000).optional(),
  order: z
    .array(
      z.object({
        column: z.string().regex(/^[a-z_]+$/),
        ascending: z.boolean(),
      }),
    )
    .max(3),
  offset: z.number().int().min(0).max(1000000),
  limit: z.number().int().min(1).max(1000),
  values: z
    .union([
      z.record(z.string(), z.unknown()),
      z.array(z.record(z.string(), z.unknown())).max(100),
    ])
    .optional(),
  conflict: z.string().max(200).optional(),
});

export function encode(value: unknown): D1Value {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number" || typeof value === "string") return value;
  return JSON.stringify(value);
}
export function decode(row: RecordData): RecordData {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      jsonColumns.has(key) && typeof value === "string"
        ? JSON.parse(value)
        : booleanColumns.has(key)
          ? Boolean(value)
          : value,
    ]),
  );
}
export async function rowById(
  env: Env,
  table: Table,
  id: string,
  actor?: Actor,
) {
  const p = actor ? scope(table, actor) : { sql: "1", params: [] };
  const row = await env.DB.prepare(
    `SELECT t.* FROM ${table} t WHERE t.id=? AND (${p.sql})`,
  )
    .bind(id, ...p.params.map(encode))
    .first<RecordData>();
  return row ? decode(row) : null;
}
async function validateParent(
  env: Env,
  table: Table,
  row: RecordData,
  actor: Actor,
) {
  if (
    row.client_id &&
    !(await rowById(env, "clients", String(row.client_id), actor))
  )
    throw new HttpError(403, "No tienes acceso al asesorado.");
  if (
    row.library_id &&
    !(await rowById(env, "library_items", String(row.library_id), actor))
  )
    throw new HttpError(403, "No tienes acceso al contenido.");
  if (
    row.item_id &&
    !(await rowById(env, "library_items", String(row.item_id), actor))
  )
    throw new HttpError(403, "No tienes acceso al contenido.");
  if (
    table === "library_items" &&
    actor.role !== "superadmin" &&
    row.coach_id !== actor.id
  )
    throw new HttpError(403, "El entrenador no corresponde.");
  if (
    table === "clients" &&
    actor.role !== "superadmin" &&
    actor.role !== "client" &&
    row.coach_id !== actor.id
  )
    throw new HttpError(403, "El entrenador no corresponde.");
  if (table === "invitations") {
    if (
      row.created_by !== actor.id &&
      actor.role !== "superadmin" &&
      row.user_id !== actor.id
    )
      throw new HttpError(403, "Invitación no autorizada.");
    if (
      row.intended_role === "coach" &&
      actor.role !== "superadmin" &&
      row.user_id !== actor.id
    )
      throw new HttpError(403, "Solo Julian puede invitar entrenadores.");
  }
  if (table === "files") {
    if (row.progress_month || (actor.role === "client" && row.kind === "photo"))
      throw new HttpError(403, "Las fotos mensuales se gestionan desde Progreso.");
    for (const [field, parent] of [
      ["plan_id", "plans"],
      ["payment_id", "payments"],
    ] as const) {
      if (row[field]) {
        const target = await rowById(env, parent, String(row[field]), actor);
        if (!target || target.client_id !== row.client_id)
          throw new HttpError(
            403,
            "El archivo no corresponde al plan o cobro.",
          );
      }
    }
    const prefix = row.client_id
      ? `${row.client_id}/`
      : `library/${row.library_id}/`;
    if (!String(row.path).startsWith(prefix) || String(row.path).includes(".."))
      throw new HttpError(400, "Ruta de archivo inválida.");
  }
}

async function guardMutation(
  env: Env,
  table: Table,
  actor: Actor,
  operation: string,
  input: RecordData,
  previous: RecordData | null,
  privileged: boolean,
) {
  requireColumns(input, allowedColumns(table, actor, privileged, operation));
  const merged = { ...previous, ...input };
  await validateParent(env, table, merged, actor);
  if (
    actor.role === "client" &&
    table === "clients" &&
    merged.user_id !== actor.id
  )
    throw new HttpError(403, "No tienes permiso.");
  if (table === "clients" && actor.role === "client" && input.status) {
    const invite = await env.DB.prepare(
      "SELECT id FROM invitations WHERE user_id=? AND client_id=? AND intended_role='client' AND status='pending'",
    )
      .bind(actor.id, merged.id)
      .first();
    if (!privileged || input.status !== "active" || !invite)
      throw new HttpError(403, "El estado solo lo puede modificar Jhon.");
  }
  if (table === "profiles") {
    if (actor.role === "coach") {
      const own = await env.DB.prepare(
        "SELECT id FROM clients WHERE user_id=? AND coach_id=?",
      )
        .bind(merged.id, actor.id)
        .first();
      if (!own && merged.id !== actor.id)
        throw new HttpError(403, "No tienes permiso.");
      if (input.role) throw new HttpError(403, "No puedes asignar roles.");
    }
    if (actor.role === "client" && (input.role || input.status)) {
      const invitation = await env.DB.prepare(
        "SELECT intended_role FROM invitations WHERE user_id=? AND email=? AND status='pending' ORDER BY created_at DESC LIMIT 1",
      )
        .bind(actor.id, actor.email)
        .first<{ intended_role: string }>();
      if (
        !privileged ||
        merged.id !== actor.id ||
        !invitation ||
        (input.role && input.role !== invitation.intended_role) ||
        input.status !== "active"
      )
        throw new HttpError(403, "La invitación no permite ese rol.");
    }
    if (merged.id !== actor.id && actor.role === "client")
      throw new HttpError(403, "No tienes permiso.");
  }
  if (
    table === "clients" &&
    actor.role === "client" &&
    (operation === "insert" || operation === "delete")
  )
    throw new HttpError(403, "No tienes permiso.");
  if (table === "messages") {
    if (operation === "insert" && input.sender_id !== actor.id)
      throw new HttpError(403, "El remitente no corresponde.");
    if (operation === "update" && previous?.sender_id === actor.id)
      throw new HttpError(403, "Solo el destinatario puede marcar la lectura.");
  }
  if (table === "notifications" && merged.user_id !== actor.id)
    throw new HttpError(403, "No tienes permiso.");
  if (
    table === "coach_notes" &&
    operation !== "delete" &&
    merged.author_id !== actor.id
  )
    throw new HttpError(403, "El autor no corresponde.");
  if (table === "check_ins" && actor.role === "client" && previous?.reviewed_at)
    throw new HttpError(403, "La revisión ya fue respondida.");
  if (
    table === "ai_messages" &&
    (input.status !== "failed" || merged.role !== "user")
  )
    throw new HttpError(403, "No puedes modificar el historial IA.");
  if (
    table === "files" &&
    (previous?.kind === "receipt" || (operation === "update" && input.kind === "receipt"))
  )
    throw new HttpError(403, "Los comprobantes se gestionan desde Pagos.");
  if (
    table === "files" &&
    operation === "insert" &&
    input.uploaded_by !== actor.id
  )
    throw new HttpError(403, "El propietario del archivo no corresponde.");
  if (
    table === "files" &&
    operation === "delete" &&
    actor.role === "client" &&
    previous?.uploaded_by !== actor.id
  )
    throw new HttpError(403, "No puedes eliminar ese archivo.");
  for (const key of [
    "id",
    "client_id",
    "coach_id",
    "user_id",
    "library_id",
    "plan_id",
    "payment_id",
    "item_id",
    "uploaded_by",
    "sender_id",
    "author_id",
    "created_by",
  ]) {
    if (previous && key in input && input[key] !== previous[key])
      throw new HttpError(
        403,
        "No puedes reasignar el propietario de un registro.",
      );
  }
}

function filtersSql(
  filters: Filter[],
  columns: Set<string>,
  params: D1Value[],
) {
  return filters
    .map((f) => {
      if (!columns.has(f.column))
        throw new HttpError(400, "Columna desconocida.");
      const name = `t.${f.column}`;
      if (f.op === "is" || f.op === "not.is") {
        if (f.value !== null) throw new HttpError(400, "Filtro inválido.");
        return `${name} IS ${f.op === "not.is" ? "NOT " : ""}NULL`;
      }
      if (f.op === "in") {
        const values = z
          .array(z.union([z.string(), z.number(), z.boolean()]))
          .max(100)
          .parse(f.value);
        if (!values.length) return "0";
        params.push(...values.map(encode));
        return `${name} IN (${values.map(() => "?").join(",")})`;
      }
      params.push(encode(f.value));
      return `${name} ${{ eq: "=", neq: "!=", gte: ">=", lte: "<=", gt: ">", lt: "<" }[f.op]} ?`;
    })
    .join(" AND ");
}

export async function queryDatabase(
  env: Env,
  actor: Actor,
  raw: unknown,
  privileged = false,
) {
  const q = querySchema.parse(raw) as Query & { table: Table };
  const metadata = await env.DB.prepare(`PRAGMA table_info(${q.table})`).all<{
    name: string;
  }>();
  const columns = new Set(metadata.results.map((c) => c.name));
  const selected =
    q.columns === "*"
      ? "t.*"
      : q.columns
          .split(",")
          .map((c) => {
            if (!columns.has(c))
              throw new HttpError(400, "Columna desconocida.");
            return `t.${c}`;
          })
          .join(",");
  const p =
    privileged && q.table === "invitations" && actor.role !== "superadmin"
      ? { sql: "(t.created_by=? OR t.user_id=?)", params: [actor.id, actor.id] }
      : privileged && q.table === "clients" && actor.role === "client"
        ? { sql: "t.user_id=?", params: [actor.id] }
        : scope(q.table, actor);
  const params = p.params.map(encode);
  const parts = [`(${p.sql})`];
  const filters = filtersSql(q.filters, columns, params);
  if (filters) parts.push(filters);
  if (q.or) {
    const alternatives = q.or.split(",").map((part) => {
      const match = part.match(
        /^([a-z_]+)\.(not\.is|eq|gt|gte|lt|lte|is)\.(.+)$/,
      );
      if (!match) throw new HttpError(400, "Filtro inválido.");
      const value =
        match[3] === "null"
          ? null
          : match[3] === "true"
            ? true
            : match[3] === "false"
              ? false
              : match[3];
      return filtersSql(
        [{ column: match[1], op: match[2] as Filter["op"], value }],
        columns,
        params,
      );
    });
    parts.push(`(${alternatives.join(" OR ")})`);
  }
  const where = parts.join(" AND ");
  if (q.operation === "select") {
    const order = q.order
      .map((o) => {
        if (!columns.has(o.column)) throw new HttpError(400, "Orden inválido.");
        return `t.${o.column} ${o.ascending ? "ASC" : "DESC"}`;
      })
      .join(",");
    const result = await env.DB.prepare(
      `SELECT ${selected} FROM ${q.table} t WHERE ${where}${order ? ` ORDER BY ${order}` : ""} LIMIT ? OFFSET ?`,
    )
      .bind(...params, q.limit, q.offset)
      .all<RecordData>();
    return result.results.map(decode);
  }
  const allowed = allowedColumns(q.table, actor, privileged, q.operation);
  if (allowed?.length === 0)
    throw new HttpError(403, "Esta operación no está permitida.");
  const records = Array.isArray(q.values)
    ? q.values
    : q.values
      ? [q.values]
      : [];
  if (q.operation === "insert" || q.operation === "upsert") {
    const statements: D1PreparedStatement[] = [];
    for (const rawRecord of records) {
      const input = Object.fromEntries(
        Object.entries(rawRecord).filter(([, v]) => v !== undefined),
      );
      if (Object.keys(input).some((k) => !columns.has(k)))
        throw new HttpError(400, "Columna desconocida.");
      let previous: RecordData | null = null;
      const conflict = q.conflict?.split(",") || [];
      if (q.operation === "upsert") {
        if (
          !conflict.length ||
          conflict.some((c) => !columns.has(c) || !(c in input))
        )
          throw new HttpError(400, "Conflicto inválido.");
        const current = await env.DB.prepare(
          `SELECT * FROM ${q.table} WHERE ${conflict.map((k) => `${k}=?`).join(" AND ")}`,
        )
          .bind(...conflict.map((k) => encode(input[k])))
          .first<RecordData>();
        previous = current ? decode(current) : null;
        if (
          previous &&
          !(await rowById(env, q.table, String(previous.id), actor))
        )
          throw new HttpError(403, "No tienes acceso a ese registro.");
      }
      await guardMutation(
        env,
        q.table,
        actor,
        previous ? "update" : "insert",
        input,
        previous,
        privileged,
      );
      const keys = Object.keys(input);
      const updates = keys.filter((k) => !conflict.includes(k));
      let sql = `INSERT INTO ${q.table}(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`;
      if (q.operation === "upsert")
        sql += ` ON CONFLICT(${conflict.join(",")}) DO UPDATE SET ${updates.map((k) => `${k}=excluded.${k}`).join(",")}`;
      statements.push(
        env.DB.prepare(`${sql} RETURNING *`).bind(
          ...keys.map((k) => encode(input[k])),
        ),
      );
    }
    if (!statements.length) return [];
    return (await env.DB.batch<RecordData>(statements)).flatMap((r) =>
      r.results.map(decode),
    );
  }
  if (
    q.operation === "update" &&
    (!records[0] || Object.keys(records[0]).some((k) => !columns.has(k)))
  )
    throw new HttpError(400, "Campos inválidos.");
  if (!q.filters.length)
    throw new HttpError(400, "Las mutaciones necesitan un filtro.");
  const existing = await env.DB.prepare(
    `SELECT t.* FROM ${q.table} t WHERE ${where} LIMIT 1001`,
  )
    .bind(...params)
    .all<RecordData>();
  if (existing.results.length > 1000)
    throw new HttpError(400, "Demasiados registros para una sola operación.");
  for (const record of existing.results)
    await guardMutation(
      env,
      q.table,
      actor,
      q.operation,
      records[0] || {},
      decode(record),
      privileged,
    );
  if (!existing.results.length) return [];
  if (q.operation === "delete") {
    const r = await env.DB.prepare(
      `DELETE FROM ${q.table} AS t WHERE ${where} RETURNING *`,
    )
      .bind(...params)
      .all<RecordData>();
    return r.results.map(decode);
  }
  const input = records[0],
    keys = Object.keys(input);
  if (!keys.length) throw new HttpError(400, "No hay cambios.");
  const r = await env.DB.prepare(
    `UPDATE ${q.table} AS t SET ${keys.map((k) => `${k}=?`).join(",")} WHERE ${where} RETURNING *`,
  )
    .bind(...keys.map((k) => encode(input[k])), ...params)
    .all<RecordData>();
  return r.results.map(decode);
}
