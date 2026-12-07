import "server-only";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { fetchWorker } from "@/lib/backend/worker-transport";
import type { Filter, Query } from "./protocol";

// Dynamic table results preserve the existing server-action interface. The Worker
// validates tables, columns, payloads and ownership before executing bound SQL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = { id: string; [key: string]: any };
type Result<T> =
  | { data: T; error: null }
  | { data: null; error: { message: string; status?: number; code?: string } };
export const sessionCookie = "fitness_session";
export const appOrigin = () =>
  process.env.FITNESS_APP_ORIGIN || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3300";
export const sessionOptions = (origin = appOrigin()) => ({
  httpOnly: true,
  secure: origin.startsWith("https://"),
  sameSite: "lax" as const,
  path: "/",
  maxAge: 7 * 24 * 3600,
});
export const configured = () =>
  Boolean(
    process.env.CLOUDFLARE_BACKEND_URL && process.env.CLOUDFLARE_BACKEND_KEY,
  );
export async function backendHeaders(privileged = false) {
  if (!configured())
    throw new Error("El backend de Cloudflare no está configurado.");
  const token = (await cookies()).get(sessionCookie)?.value;
  return {
    "x-backend-key": process.env.CLOUDFLARE_BACKEND_KEY!,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(privileged ? { "x-service-mode": "1" } : {}),
  };
}
function backendUrl(path: string) {
  if (!configured())
    throw new Error("El backend de Cloudflare no está configurado.");
  return new URL(path, process.env.CLOUDFLARE_BACKEND_URL).toString();
}
export function backendFetch(path: string, init: RequestInit) {
  return fetchWorker(backendUrl(path), init);
}
async function setSession(token?: string) {
  const jar = await cookies();
  if (!token) jar.delete(sessionCookie);
  else jar.set(sessionCookie, token, sessionOptions());
}
class QueryBuilder implements PromiseLike<Result<DbRow[]>> {
  private query: Query;
  constructor(
    table: string,
    private client: BackendClient,
  ) {
    this.query = {
      table,
      operation: "select",
      columns: "*",
      filters: [],
      order: [],
      offset: 0,
      limit: 1000,
    };
  }
  select(columns = "*") {
    this.query.columns = columns;
    return this;
  }
  insert(values: Query["values"]) {
    this.query.operation = "insert";
    this.query.values = values;
    return this;
  }
  upsert(values: Query["values"], options?: { onConflict: string }) {
    this.query.operation = "upsert";
    this.query.values = values;
    this.query.conflict = options?.onConflict;
    return this;
  }
  update(values: Record<string, unknown>) {
    this.query.operation = "update";
    this.query.values = values;
    return this;
  }
  delete() {
    this.query.operation = "delete";
    return this;
  }
  private filter(column: string, op: Filter["op"], value: unknown) {
    this.query.filters.push({ column, op, value });
    return this;
  }
  eq(column: string, value: unknown) {
    return this.filter(column, "eq", value);
  }
  neq(column: string, value: unknown) {
    return this.filter(column, "neq", value);
  }
  in(column: string, value: unknown[]) {
    return this.filter(column, "in", value);
  }
  is(column: string, value: null) {
    return this.filter(column, "is", value);
  }
  not(column: string, operator: "is", value: null) {
    return this.filter(column, `not.${operator}`, value);
  }
  gte(column: string, value: unknown) {
    return this.filter(column, "gte", value);
  }
  lte(column: string, value: unknown) {
    return this.filter(column, "lte", value);
  }
  gt(column: string, value: unknown) {
    return this.filter(column, "gt", value);
  }
  lt(column: string, value: unknown) {
    return this.filter(column, "lt", value);
  }
  or(value: string) {
    this.query.or = value;
    return this;
  }
  order(column: string, options?: { ascending?: boolean }) {
    this.query.order.push({ column, ascending: options?.ascending !== false });
    return this;
  }
  range(start: number, end: number) {
    this.query.offset = start;
    this.query.limit = end - start + 1;
    return this;
  }
  limit(limit: number) {
    this.query.limit = limit;
    return this;
  }
  private run() {
    return this.client.call<DbRow[]>("/query", this.query);
  }
  async single(): Promise<Result<DbRow>> {
    const result = await this.run();
    if (result.error) return { data: null, error: result.error };
    return result.data?.length === 1
      ? { data: result.data[0], error: null }
      : { data: null, error: { message: "No se encontró un registro único." } };
  }
  async maybeSingle(): Promise<Result<DbRow | null>> {
    const result = await this.run();
    if (result.error) return { data: null, error: result.error };
    return (result.data?.length || 0) <= 1
      ? { data: result.data?.[0] || null, error: null }
      : { data: null, error: { message: "Se encontraron varios registros." } };
  }
  then<TResult1 = Result<DbRow[]>, TResult2 = never>(
    onfulfilled?:
      | ((value: Result<DbRow[]>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.run().then(onfulfilled, onrejected);
  }
}
class BackendClient {
  constructor(private privileged = false) {}
  async call<T>(
    path: string,
    body?: unknown,
    binary?: { body: Uint8Array; type: string },
  ): Promise<Result<T>> {
    try {
      const response = await backendFetch(path, {
        method: "POST",
        cache: "no-store",
        headers: {
          ...(await backendHeaders(this.privileged)),
          "content-type": binary?.type || "application/json",
        },
        body: binary ? Buffer.from(binary.body) : JSON.stringify(body || {}),
      });
      const result = (await response.json()) as Result<T>;
      if (!response.ok)
        return {
          data: null,
          error: {
            status: response.status,
            code: result.error?.code,
            message:
              result.error?.message || "No se pudo completar la operación.",
          },
        };
      return result;
    } catch (error) {
      unstable_rethrow(error);
      return {
        data: null,
        error: {
          message: "No se pudo conectar con el backend. Inténtalo de nuevo.",
        },
      };
    }
  }
  from(table: string) {
    return new QueryBuilder(table, this);
  }
  rpc(name: string, body: unknown) {
    return this.call<string | null>(`/commands/${name}`, body);
  }
  auth = {
    getUser: async () => {
      const r = await this.call<{ user: { id: string; email: string } | null }>(
        "/auth/user",
      );
      return { data: r.data || { user: null }, error: r.error };
    },
    signInWithPassword: async (input: { email: string; password: string }) => {
      const r = await this.call<{ token: string }>("/auth/login", input);
      if (r.data) await setSession(r.data.token);
      return r;
    },
    signOut: async () => {
      const r = await this.call("/auth/logout");
      await setSession();
      return r;
    },
    resetPasswordForEmail: (email: string, options?: unknown) => {
      void options;
      return this.call("/auth/recover", { email });
    },
    updateUser: (input: { password: string }) =>
      this.call("/auth/password", input),
    verifyOtp: (input: { token_hash: string; type: string }) =>
      this.call<{ token: string }>("/auth/activate", input),
    admin: {
      generateLink: (input: {
        type: string;
        email: string;
        options?: unknown;
      }) =>
        this.call<{
          user: { id: string; email: string };
          properties: { hashed_token: string };
        }>("/auth/admin-link", input),
      deleteUser: (userId: string) =>
        this.call("/auth/admin-delete", { user_id: userId }),
    },
  };
  storage = {
    from: (bucket: string) => {
      if (bucket !== "coach-private")
        throw new Error("El almacenamiento no existe.");
      return {
        upload: (
          path: string,
          body: Uint8Array,
          options: { contentType: string; upsert?: boolean },
        ) =>
          this.call(
            `/storage/upload?path=${encodeURIComponent(path)}`,
            undefined,
            { body, type: options.contentType },
          ),
        copy: (source: string, destination: string) =>
          this.call("/storage/copy", { source, destination }),
        remove: (paths: string[]) => this.call("/storage/remove", { paths }),
        createSignedUrl: (path: string, expires: number) =>
          this.call<{ signedUrl: string }>("/storage/sign", { path, expires }),
      };
    },
  };
}
export async function serverDb() {
  return new BackendClient();
}
export function adminDb() {
  return new BackendClient(true);
}
