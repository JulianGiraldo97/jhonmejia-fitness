import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dayInZone, type PlanData } from "../../src/lib/domain";

export type Credentials = { email: string; password: string };
export type Coach = Credentials & { id: string; token: string };
export type ClientAccount = Credentials & { id: string; name: string };

export const testZone = "America/Bogota";
export const exerciseName = "Sentadilla QA";
export const mealName = "Desayuno QA";

export function credentials(label: string): Credentials {
  return {
    email: `${label}-${randomUUID().slice(0, 8)}@test.invalid`,
    password: randomUUID(),
  };
}

async function api<T>(
  path: string,
  body: unknown = {},
  token?: string,
  service = false,
): Promise<T> {
  const origin = process.env.CLOUDFLARE_BACKEND_URL;
  const keys = process.env.FITNESS_E2E_ROLE_KEY_FILE;
  if (!keys || !origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
    throw new Error("La preparación requiere un Worker local desechable.");
  }
  const { BACKEND_API_KEY, MIGRATION_KEY } = JSON.parse(readFileSync(keys, "utf8"));
  const response = await fetch(origin + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-backend-key": BACKEND_API_KEY,
      ...(path === "/internal/bootstrap" ? { "x-migration-key": MIGRATION_KEY } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(service ? { "x-service-mode": "1" } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok || result.error) {
    throw new Error(`Preparación ${path} (${response.status}): ${result.error?.message ?? "Error del Worker"}`);
  }
  return result.data;
}

export default async function bootstrap() {
  const { url } = await api<{ url: string }>("/internal/bootstrap");
  const { token } = await api<{ token: string }>("/auth/activate", {
    type: "recovery",
    token_hash: new URL(url).searchParams.get("token_hash"),
  });
  process.env.FITNESS_E2E_ROLE_BOOTSTRAP_TOKEN = token;
}

function query(
  token: string,
  table: string,
  operation: "insert" | "update",
  values: Record<string, unknown>,
  id?: string,
) {
  return api<{ id: string }[]>("/query", {
    table,
    operation,
    values,
    columns: "id",
    order: [],
    offset: 0,
    limit: 1,
    filters: id ? [{ column: "id", op: "eq", value: id }] : [],
  }, token, true);
}

async function provision(actor: string, account: Credentials, name: string) {
  const invite = await api<{
    user: { id: string };
    properties: { hashed_token: string };
  }>("/auth/admin-link", {
    email: account.email,
    type: "invite",
    options: { data: { full_name: name } },
  }, actor);
  const { token } = await api<{ token: string }>("/auth/activate", {
    type: "invite",
    token_hash: invite.properties.hashed_token,
  });
  await api("/auth/password", { password: account.password }, token);
  return { id: invite.user.id, token };
}

export async function createCoach(): Promise<Coach> {
  const root = process.env.FITNESS_E2E_ROLE_BOOTSTRAP_TOKEN;
  if (!root) throw new Error("Falta inicializar la sesión de preparación.");
  const account = credentials("coach");
  const coach = await provision(root, account, "Entrenador QA");
  const [profile] = await query(root, "profiles", "update", {
    role: "coach",
    status: "active",
  }, coach.id);
  if (!profile) throw new Error("No se creó el perfil del entrenador de prueba.");
  return { ...account, ...coach };
}

export async function createClient(coach: Coach): Promise<ClientAccount> {
  const account = credentials("lucia.rios");
  const name = "Lucía Ríos QA";
  const user = await provision(coach.token, account, name);
  const [client] = await query(coach.token, "clients", "insert", {
    user_id: user.id,
    coach_id: coach.id,
    email: account.email,
    full_name: name,
    status: "active",
  });
  return { ...account, id: client.id, name };
}

export async function seedPlan(
  coach: Coach,
  client: ClientAccount,
  kind: "training" | "nutrition",
  options: { documentOnly?: boolean } = {},
) {
  const yesterday = dayInZone(testZone, new Date(Date.now() - 86_400_000));
  const data: PlanData = {
    days: Array.from({ length: 7 }, (_, index) => ({
      day: index + 1,
      title: kind === "training" ? "Sesión de fuerza QA" : "Menú diario QA",
      items: options.documentOnly ? [] : [{
        id: randomUUID(),
        title: kind === "training" ? exerciseName : mealName,
        sets: 2,
        reps: "10",
        rest: 60,
        quantity: "Avena y fruta · 250 g",
        calories: 420,
        protein: 18,
        carbs: 57,
        fat: 13,
        notes: "",
        video_url: "",
      }],
    })),
  };
  return api("/commands/assign_plan", {
    p_client_id: client.id,
    p_kind: kind,
    p_title: kind === "training" ? "Rutina de fuerza QA" : "Nutrición QA",
    p_start: yesterday,
    p_end: dayInZone(testZone, new Date(Date.now() + 30 * 86_400_000)),
    p_data: data,
  }, coach.token);
}

export async function seedCalendar(coach: Coach, callDetails: string) {
  const authorization = await api<{ url: string }>("/agenda/google-start", {}, coach.token);
  // The isolated Worker's Google provider accepts a synthetic authorization code.
  await api("/agenda/google-finish", {
    code: "fixture-code",
    state: new URL(authorization.url).searchParams.get("state"),
  }, coach.token);
  await api("/agenda/set-hours", {
    coachId: coach.id,
    windows: Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      start: "09:00",
      end: "11:00",
    })),
    callDetails,
  }, coach.token);
}
