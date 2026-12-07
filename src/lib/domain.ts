import { z } from "zod";
import type { PaymentHistory, PlanDocument, ProgressEntry } from "./coaching";
export type Role = "superadmin" | "coach" | "client";
export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: string;
  timezone: string;
  phone: string;
};
export type Client = {
  id: string;
  user_id: string | null;
  coach_id: string;
  full_name: string;
  email: string;
  status: string;
  referral_code: string;
  created_at: string;
  details: Record<string, string>;
};
export const planItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(150),
  exercise_id: z.string().optional(),
  sets: z.coerce.number().int().min(1).max(20).default(3),
  reps: z.string().max(80).default("10–12"),
  rest: z.coerce.number().int().min(0).max(900).default(60),
  quantity: z.string().max(200).default(""),
  calories: z.coerce.number().min(0).max(10000).default(0),
  protein: z.coerce.number().min(0).max(1000).default(0),
  carbs: z.coerce.number().min(0).max(1000).default(0),
  fat: z.coerce.number().min(0).max(1000).default(0),
  notes: z.string().max(3000).default(""),
  video_url: z.string().max(1000).default(""),
});
export const planDataSchema = z
  .object({
    days: z
      .array(
        z.object({
          day: z.number().int().min(1).max(7),
          title: z.string().max(150),
          items: z.array(planItemSchema).max(30),
        }),
      )
      .length(7),
  })
  .refine(
    (data) => new Set(data.days.map((d) => d.day)).size === 7,
    "Los días deben ser únicos.",
  );
export type PlanItem = z.infer<typeof planItemSchema>;
export type PlanData = z.infer<typeof planDataSchema>;
export type Plan = {
  id: string;
  client_id: string;
  kind: "training" | "nutrition";
  title: string;
  starts_on: string;
  ends_on: string;
  active: boolean;
  created_at?: string;
  superseded_on?: string | null;
  data: PlanData;
  template_id: string | null;
};
export type LibraryItem = {
  id: string;
  coach_id: string;
  kind: string;
  title: string;
  description: string;
  category: string;
  video_url: string;
  published: boolean;
  audience: string;
  data: PlanData | Record<string, unknown>;
};
export type Row = {
  id: string;
  client_id?: string;
  created_at?: string;
  [key: string]: unknown;
};
export type Workspace = {
  profile: Profile;
  clients: Client[];
  profiles: Profile[];
  library: LibraryItem[];
  plans: Plan[];
  logs: Row[];
  measurements: Row[];
  monthlyProgress?: ProgressEntry[];
  planDocuments?: Record<string, PlanDocument>;
  files: Row[];
  checkIns: Row[];
  notes: Row[];
  messages: Row[];
  aiConversations: Row[];
  aiMessages: Row[];
  payments: Row[];
  paymentHistory?: PaymentHistory;
  referrals: Row[];
  tickets: Row[];
  notifications: Row[];
  progress: Row[];
  assignments: Row[];
  invitations: Row[];
  settings: Row;
};
export type ActionResult = {
  ok: boolean;
  message: string;
  id?: string;
  url?: string;
};
export const workoutSetsSchema = z
  .array(
    z.object({
      item_id: z.string(),
      set: z.number().int().min(1).max(20),
      weight: z.number().min(0).max(1000),
      reps: z.number().int().min(0).max(1000),
    }),
  )
  .max(600);
export type WorkoutSet = z.infer<typeof workoutSetsSchema.element>;
export type WorkoutData = { notes: string; sets: WorkoutSet[] };
export type WorkoutChanges = {
  notes?: { before: string; value: string };
  sets?: { before: WorkoutSet[]; value: WorkoutSet[] };
};
export type WorkoutSaveResult = ActionResult & { conflict?: boolean };
export const weekdays = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
export function emptyPlan(): PlanData {
  return {
    days: weekdays.map((title, i) => ({ day: i + 1, title, items: [] })),
  };
}
export function dayInZone(timezone: string, date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return dayInZone("UTC", date);
  }
}
export function weekday(day: string) {
  const n = new Date(`${day}T12:00:00Z`).getUTCDay();
  return n === 0 ? 7 : n;
}
export function monday(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - weekday(day) + 1);
  return d.toISOString().slice(0, 10);
}
export function currentPlan(
  plans: Plan[],
  clientId: string,
  kind: Plan["kind"],
  day: string,
) {
  return plans
    .filter(
      (p) =>
        p.client_id === clientId &&
        p.kind === kind &&
        p.starts_on <= day &&
        p.ends_on >= day &&
        (!p.superseded_on || day < p.superseded_on),
    )
    .sort(
      (a, b) =>
        b.starts_on.localeCompare(a.starts_on) ||
        (b.created_at || "").localeCompare(a.created_at || ""),
    )[0];
}
export function adherence(
  plans: Plan[],
  logs: Row[],
  clientId: string,
  today: string,
) {
  const start = monday(today);
  const completedDays = new Set(
    logs
      .filter((log) => log.client_id === clientId && log.kind === "workout" && log.completed)
      .map((log) => log.day),
  );
  let assigned = 0,
    complete = 0;
  for (let day = start; day <= today; ) {
    const p = currentPlan(plans, clientId, "training", day);
    const completed = completedDays.has(day);
    if (completed || p?.data.days.find((d) => d.day === weekday(day))?.items.length)
      assigned++;
    if (completed) complete++;
    const next = new Date(`${day}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    day = next.toISOString().slice(0, 10);
  }
  return {
    assigned,
    complete,
    percentage: assigned ? Math.round((complete / assigned) * 100) : null,
  };
}
export const money = (value: number, currency = "COP") =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
export const formatDate = (value: string) =>
  new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
export function activityRegistrationMessage(day: string) {
  return `El registro se habilita el ${formatDate(day)}.`;
}
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}
export function videoEmbed(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
    ) {
      const id =
        url.searchParams.get("v") ||
        url.pathname.split("/").filter(Boolean).at(-1);
      return id && /^[\w-]{11}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }
    if (url.hostname === "youtu.be") {
      const id = url.pathname.slice(1);
      return /^[\w-]{11}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }
    if (
      ["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(url.hostname)
    ) {
      const id = url.pathname.split("/").filter(Boolean).at(-1);
      return id && /^\d+$/.test(id)
        ? `https://player.vimeo.com/video/${id}`
        : null;
    }
  } catch {}
  return null;
}
export function safeNext(value: string | null) {
  return value &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !/[\\\x00-\x20]/.test(value)
    ? value
    : "/app";
}
export function labelStatus(status: string) {
  return (
    (
      {
        active: "Activo",
        invited: "Invitado",
        paused: "Pausado",
        archived: "Archivado",
        pending: "Pendiente",
        review: "En revisión",
        paid: "Pagado",
        rejected: "Rechazado",
        open: "Abierto",
        closed: "Resuelto",
        converted: "Convertido",
        rewarded: "Recompensa entregada",
      } as Record<string, string>
    )[status] || status
  );
}

export function strengthHistory(plans: Plan[], logs: Row[], clientId: string) {
  const days = new Map<
    string,
    {
      id: string;
      exercise_key: string;
      exercise: string;
      day: string;
      weight: number;
      reps: number;
    }
  >();
  for (const log of logs.filter(
    (l) => l.client_id === clientId && l.kind === "workout",
  )) {
    const plan = plans.find(
      (p) => p.id === log.plan_id && p.client_id === clientId,
    );
    const sets =
      (
        log.data as
          | { sets?: { item_id: string; weight: number; reps: number }[] }
          | undefined
      )?.sets || [];
    for (const set of sets) {
      const item = plan?.data.days
        .flatMap((d) => d.items)
        .find((i) => i.id === set.item_id);
      if (!item) continue;
      const exerciseKey =
        item.exercise_id || item.title.trim().toLocaleLowerCase("es");
      const id = `${exerciseKey}-${String(log.day)}`;
      const previous = days.get(id);
      days.set(id, {
        id,
        exercise_key: exerciseKey,
        exercise: item.title,
        day: String(log.day),
        weight: Math.max(previous?.weight || 0, Number(set.weight) || 0),
        reps: Math.max(previous?.reps || 0, Number(set.reps) || 0),
      });
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
