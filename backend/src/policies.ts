import type { Actor, RecordData } from "./security";
import { HttpError } from "./security";
import type { Table } from "./tables";

export interface Scope {
  sql: string;
  params: unknown[];
}
export function clientScope(actor: Actor, alias = "c"): Scope {
  if (actor.status !== "active") return { sql: "0", params: [] };
  if (actor.role === "superadmin") return { sql: "1", params: [] };
  return actor.role === "coach"
    ? { sql: `${alias}.coach_id=?`, params: [actor.id] }
    : {
        sql: `${alias}.user_id=? AND ${alias}.status='active'`,
        params: [actor.id],
      };
}
export function scope(table: Table, actor: Actor, alias = "t"): Scope {
  const c = clientScope(actor);
  const ownClient = (column = "client_id") => ({
    sql: `EXISTS(SELECT 1 FROM clients c WHERE c.id=${alias}.${column} AND (${c.sql}))`,
    params: c.params,
  });
  if (table === "profiles") {
    if (actor.status !== "active")
      return { sql: `${alias}.id=?`, params: [actor.id] };
    if (actor.role === "superadmin") return { sql: "1", params: [] };
    if (actor.role === "coach")
      return {
        sql: `(${alias}.id=? OR EXISTS(SELECT 1 FROM clients c WHERE c.user_id=${alias}.id AND c.coach_id=?))`,
        params: [actor.id, actor.id],
      };
    return { sql: `${alias}.id=?`, params: [actor.id] };
  }
  if (actor.status !== "active") return { sql: "0", params: [] };
  if (table === "app_settings") return { sql: "1", params: [] };
  if (table === "clients") return clientScope(actor, alias);
  if (table === "notifications")
    return { sql: `${alias}.user_id=?`, params: [actor.id] };
  if (table === "invitations")
    return actor.role === "superadmin"
      ? { sql: "1", params: [] }
      : {
          sql: `${alias}.${actor.role === "coach" ? "created_by" : "user_id"}=?`,
          params: [actor.id],
        };
  if (table === "library_items") {
    if (actor.role === "superadmin") return { sql: "1", params: [] };
    if (actor.role === "coach")
      return { sql: `${alias}.coach_id=?`, params: [actor.id] };
    return {
      sql: `${alias}.published=1 AND EXISTS(SELECT 1 FROM clients c WHERE c.user_id=? AND c.status='active' AND c.coach_id=${alias}.coach_id AND (${alias}.kind='exercise' OR (${alias}.kind='academy' AND (${alias}.audience='all' OR EXISTS(SELECT 1 FROM academy_assignments aa WHERE aa.client_id=c.id AND aa.item_id=${alias}.id)))))`,
      params: [actor.id],
    };
  }
  if (table === "coach_notes" && actor.role === "client")
    return { sql: "0", params: [] };
  if (table === "ai_messages")
    return {
      sql: `EXISTS(SELECT 1 FROM ai_conversations ac JOIN clients c ON c.id=ac.client_id WHERE ac.id=${alias}.conversation_id AND (${c.sql}))`,
      params: c.params,
    };
  if (table === "files") {
    const l = scope("library_items", actor, "l");
    return {
      sql: `(EXISTS(SELECT 1 FROM clients c WHERE c.id=${alias}.client_id AND (${c.sql})) OR EXISTS(SELECT 1 FROM library_items l WHERE l.id=${alias}.library_id AND (${l.sql})))`,
      params: [...c.params, ...l.params],
    };
  }
  return ownClient();
}

export function allowedColumns(
  table: Table,
  actor: Actor,
  privileged: boolean,
  operation: string,
): string[] | null {
  if (actor.status !== "active")
    throw new HttpError(403, "La cuenta está pausada.");
  const coach = actor.role !== "client";
  if (table === "profiles") {
    if (privileged && actor.role === "superadmin")
      return ["role", "status", "full_name", "phone", "timezone"];
    if (privileged && coach) return ["status", "full_name"];
    return privileged
      ? ["role", "status", "full_name", "phone", "timezone"]
      : ["full_name", "phone", "timezone"];
  }
  if (table === "app_settings") {
    if (!coach) throw new HttpError(403, "No tienes permiso.");
    return actor.role === "superadmin"
      ? null
      : [
          "brand_name",
          "tagline",
          "ai_instructions",
          "referral_reward",
          "support_email",
        ];
  }
  if (table === "notifications")
    return operation === "update" ? ["read_at"] : [];
  if (table === "messages")
    return operation === "insert"
      ? ["client_id", "sender_id", "body"]
      : operation === "update"
        ? ["read_at"]
        : [];
  if (table === "plans") return []; // Assignment/revisions are only available through the atomic command.
  if (table === "payments" && operation !== "insert") return [];
  if (table === "ai_conversations") return [];
  if (table === "ai_messages")
    return privileged && operation === "update" ? ["status"] : [];
  if (
    [
      "library_items",
      "academy_assignments",
      "coach_notes",
      "payments",
      "referrals",
      "invitations",
    ].includes(table) &&
    !coach
  ) {
    if (table === "invitations" && privileged && operation === "update")
      return ["status"];
    throw new HttpError(403, "No tienes permiso.");
  }
  if (table === "clients" && !coach)
    return privileged ? ["full_name", "status"] : ["details"];
  if (table === "check_ins" && !coach)
    return ["client_id", "day", "energy", "sleep", "comments"];
  if (table === "support_tickets" && !coach)
    return ["client_id", "title", "body"];
  return null;
}

export function requireColumns(input: RecordData, allowed: string[] | null) {
  if (allowed && Object.keys(input).some((k) => !allowed.includes(k)))
    throw new HttpError(403, "Hay campos protegidos en esta operación.");
}
