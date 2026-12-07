import { describe, it, expect } from "vitest";
import {
  emptyPlan,
  planDataSchema,
  planItemSchema,
  currentPlan,
  adherence,
  safeNext,
  videoEmbed,
  dayInZone,
  weekday,
  monday,
  type Plan,
} from "../src/lib/domain";
const item = planItemSchema.parse({ id: "exercise-1", title: "Sentadilla" });
const data = emptyPlan();
data.days[0].items = [item];
data.days[2].items = [item];
const plan: Plan = {
  id: "v1",
  client_id: "a",
  kind: "training",
  title: "Fuerza",
  starts_on: "2026-10-01",
  ends_on: "2026-10-31",
  active: true,
  template_id: null,
  data,
};
describe("Planes y registros reales", () => {
  it("exige siete días únicos y límites de entrenamiento", () => {
    expect(planDataSchema.safeParse(data).success).toBe(true);
    expect(
      planDataSchema.safeParse({ ...data, days: data.days.slice(1) }).success,
    ).toBe(false);
    expect(
      planDataSchema.safeParse({
        ...data,
        days: data.days.map(() => data.days[0]),
      }).success,
    ).toBe(false);
    expect(planItemSchema.safeParse({ ...item, sets: 100 }).success).toBe(
      false,
    );
  });
  it("elige la revisión efectiva sin perder el plan de fechas anteriores", () => {
    const old = { ...plan, active: false, superseded_on: "2026-10-15" };
    const next = {
      ...plan,
      id: "v2",
      starts_on: "2026-10-15",
      created_at: "2026-10-14T10:00:00Z",
    };
    expect(currentPlan([old, next], "a", "training", "2026-10-12")?.id).toBe(
      "v1",
    );
    expect(currentPlan([old, next], "a", "training", "2026-10-15")?.id).toBe(
      "v2",
    );
    expect(
      currentPlan([old, next], "b", "training", "2026-10-15"),
    ).toBeUndefined();
  });
  it("omite asignaciones futuras canceladas por una revisión", () => {
    const canceled = {
      ...plan,
      id: "future",
      starts_on: "2026-10-20",
      superseded_on: "2026-10-15",
      active: false,
    };
    expect(
      currentPlan([plan, canceled], "a", "training", "2026-10-20")?.id,
    ).toBe("v1");
  });
  it("calcula cumplimiento solo con días programados que ya llegaron", () => {
    expect(adherence([plan], [], "a", "2026-10-07")).toEqual({
      assigned: 2,
      complete: 0,
      percentage: 0,
    });
    expect(
      adherence(
        [plan],
        [
          {
            id: "1",
            client_id: "a",
            plan_id: "v1",
            day: "2026-10-05",
            kind: "workout",
            completed: true,
          },
        ],
        "a",
        "2026-10-07",
      ),
    ).toEqual({ assigned: 2, complete: 1, percentage: 50 });
    expect(adherence([], [], "a", "2026-10-07").percentage).toBeNull();
  });
  it("respeta la zona horaria del usuario y semanas que cruzan meses", () => {
    const instant = new Date("2026-10-12T00:30:00Z");
    expect(dayInZone("America/Bogota", instant)).toBe("2026-10-11");
    expect(dayInZone("Europe/Madrid", instant)).toBe("2026-10-12");
    expect(dayInZone("invalid", instant)).toBe("2026-10-12");
    expect(weekday("2026-11-01")).toBe(7);
    expect(monday("2026-11-01")).toBe("2026-10-26");
  });
});
describe("Navegación y contenido seguro", () => {
  it("rechaza redirecciones externas y variantes con caracteres de control", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/\n/evil.example",
      null,
    ])
      expect(safeNext(value)).toBe("/app");
    expect(safeNext("/activar")).toBe("/activar");
  });
  it("solo genera reproductores de proveedores aprobados mediante HTTPS", () => {
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(videoEmbed("https://vimeo.com/123456")).toBe(
      "https://player.vimeo.com/video/123456",
    );
    for (const url of [
      "javascript:alert(1)",
      "http://youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://example.com/video",
    ])
      expect(videoEmbed(url)).toBeNull();
  });
});

it("conserva rendimiento por ejercicio entre versiones y excluye registros ajenos", async () => {
  const { strengthHistory } = await import("../src/lib/domain");
  const old = { ...plan, id: "old" },
    next = { ...plan, id: "new" };
  const logs = [
    {
      id: "1",
      client_id: "a",
      plan_id: "old",
      day: "2026-10-05",
      kind: "workout",
      data: {
        sets: [
          { item_id: "exercise-1", weight: 50, reps: 10 },
          { item_id: "exercise-1", weight: 55, reps: 8 },
        ],
      },
    },
    {
      id: "2",
      client_id: "a",
      plan_id: "new",
      day: "2026-10-12",
      kind: "workout",
      data: { sets: [{ item_id: "exercise-1", weight: 60, reps: 12 }] },
    },
    {
      id: "3",
      client_id: "b",
      plan_id: "old",
      day: "2026-10-12",
      kind: "workout",
      data: { sets: [{ item_id: "exercise-1", weight: 999, reps: 12 }] },
    },
  ];
  const history = strengthHistory([old, next], logs, "a");
  expect(history.map((r) => r.weight)).toEqual([55, 60]);
  expect(history.map((r) => r.reps)).toEqual([10, 12]);
});

it("calcula cumplimiento semanal con una revisión a mitad de semana", () => {
  const old = { ...plan, active: false, superseded_on: "2026-10-07" },
    next = { ...plan, id: "v2", starts_on: "2026-10-07" };
  const logs = [
    {
      id: "mon",
      client_id: "a",
      plan_id: "v1",
      day: "2026-10-05",
      kind: "workout",
      completed: true,
    },
    {
      id: "wed",
      client_id: "a",
      plan_id: "v2",
      day: "2026-10-07",
      kind: "workout",
      completed: true,
    },
  ];
  expect(adherence([old, next], logs, "a", "2026-10-07")).toEqual({
    assigned: 2,
    complete: 2,
    percentage: 100,
  });
});

it("conserva una sesión completada si una revisión convierte ese día en descanso", () => {
  const day = "2026-10-07";
  const old = { ...plan, active: false, superseded_on: day };
  const next = { ...plan, id: "v2", starts_on: day, data: emptyPlan() };
  const session = { id: "wed", client_id: "a", plan_id: old.id, day, kind: "workout", completed: true };
  const logs = [session, { ...session, id: "duplicate", plan_id: next.id }];

  expect(adherence([old, next], logs, "a", day)).toEqual({
    assigned: 2,
    complete: 1,
    percentage: 50,
  });
});
