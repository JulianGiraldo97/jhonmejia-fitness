import {
  emptyPlan,
  planItemSchema,
  dayInZone,
  type Workspace,
  type Profile,
} from "../src/lib/domain";
export function fixture(role: Profile["role"] = "client"): Workspace {
  const today = dayInZone("Europe/Madrid");
  const coach: Profile = {
    id: "10000000-0000-4000-8000-000000000002",
    full_name: "Jhon Mejía",
    email: "jhon@test.invalid",
    role: "coach",
    status: "active",
    phone: "",
    timezone: "Europe/Madrid",
  };
  const client = {
    id: "20000000-0000-4000-8000-000000000001",
    user_id: "10000000-0000-4000-8000-000000000004",
    coach_id: coach.id,
    full_name: "Luis García",
    email: "luis@test.invalid",
    status: "active",
    details: { goal: "Ganar fuerza y construir hábitos" },
    referral_code: "LUIS1234",
    created_at: today,
  };
  const profile: Profile =
    role === "coach"
      ? coach
      : role === "superadmin"
        ? {
            ...coach,
            id: "10000000-0000-4000-8000-000000000001",
            full_name: "Julian Giraldo",
            role,
            email: "julian@test.invalid",
          }
        : {
            ...coach,
            id: client.user_id,
            full_name: client.full_name,
            email: client.email,
            role,
          };
  const training = emptyPlan(),
    nutrition = emptyPlan();
  const trainingId = "50000000-0000-4000-8000-000000000001";
  const nutritionId = "50000000-0000-4000-8000-000000000002";
  for (const day of training.days) {
    day.title = "Pierna y glúteos";
    day.items = [
      planItemSchema.parse({
        id: "squat",
        title: "Sentadilla con barra",
        sets: 3,
        reps: "10–12",
        rest: 90,
        notes: "Mantén el abdomen firme y controla el descenso.",
        video_url: "https://youtu.be/dQw4w9WgXcQ",
      }),
    ];
  }
  for (const day of nutrition.days) {
    day.title = "Tu energía de hoy";
    day.items = [
      planItemSchema.parse({
        id: "breakfast",
        title: "Desayuno · avena y frutas",
        quantity: "60 g de avena, 200 ml de leche, 1 banano",
        calories: 450,
        protein: 25,
        carbs: 60,
        fat: 12,
      }),
      planItemSchema.parse({
        id: "lunch",
        title: "Almuerzo · pollo y arroz",
        quantity: "150 g de pollo, 100 g de arroz, ensalada",
        calories: 520,
        protein: 45,
        carbs: 55,
        fat: 15,
      }),
    ];
  }
  return {
    profile,
    profiles: [profile, coach],
    clients: [
      client,
      {
        ...client,
        id: "20000000-0000-4000-8000-000000000002",
        user_id: "10000000-0000-4000-8000-000000000005",
        full_name: "Ana Torres",
        email: "ana@test.invalid",
        status: "invited",
      },
    ].slice(0, role === "client" ? 1 : 2),
    library: [
      {
        id: "40000000-0000-4000-8000-000000000001",
        coach_id: coach.id,
        kind: "training_template",
        title: "Fuerza · 4 semanas",
        description: "",
        category: "Fuerza",
        video_url: "",
        published: false,
        audience: "all",
        data: training,
      },
      {
        id: "40000000-0000-4000-8000-000000000002",
        coach_id: coach.id,
        kind: "academy",
        title: "Hábitos que construyen resultados",
        description:
          "Aprende a organizar tu semana y a sostener la constancia.",
        category: "Hábitos",
        video_url: "",
        published: true,
        audience: "all",
        data: {},
      },
    ],
    plans: [
      {
        id: trainingId,
        client_id: client.id,
        kind: "training",
        title: "Fuerza e hipertrofia",
        starts_on: "2026-01-01",
        ends_on: "2027-12-31",
        data: training,
        active: true,
        template_id: null,
      },
      {
        id: nutritionId,
        client_id: client.id,
        kind: "nutrition",
        title: "Alimentación para tu objetivo",
        starts_on: "2026-01-01",
        ends_on: "2027-12-31",
        data: nutrition,
        active: true,
        template_id: null,
      },
    ],
    measurements: [75, 74.4, 73.8, 73.3, 72.7].map((weight, i) => ({
      id: `m${i}`,
      client_id: client.id,
      day: `2026-09-${String(i * 5 + 1).padStart(2, "0")}`,
      weight,
      body_fat: 20 - i * 0.4,
      muscle: 56 + i * 0.2,
      chest: 102,
      waist: 82 - i,
      hip: 96,
      arm: 36,
      leg: 60,
    })),
    checkIns: [
      {
        id: "60000000-0000-4000-8000-000000000001",
        client_id: client.id,
        day: today,
        energy: 4,
        sleep: 7.5,
        comments: "Esta semana he entrenado con más energía.",
        response: "",
        reviewed_at: null,
      },
    ],
    payments: [
      {
        id: "60000000-0000-4000-8000-000000000002",
        client_id: client.id,
        title: "Asesoría integral · octubre",
        amount: 320000,
        currency: "COP",
        due_on: "2026-10-01",
        status: "pending",
        response: "",
      },
    ],
    messages: [],
    aiConversations: [],
    aiMessages: [],
    notes: [],
    files: [
      {
        id: "70000000-0000-4000-8000-000000000001",
        client_id: client.id,
        plan_id: trainingId,
        kind: "pdf",
        name: "Rutina de prueba.pdf",
      },
      {
        id: "70000000-0000-4000-8000-000000000002",
        client_id: client.id,
        plan_id: nutritionId,
        kind: "pdf",
        name: "Menú de prueba.pdf",
      },
    ],
    logs: [40, 45, 50].map((weight, i) => ({
      id: `load${i}`,
      client_id: client.id,
      plan_id: trainingId,
      day: `2026-09-${String(i * 7 + 1).padStart(2, "0")}`,
      kind: "workout",
      completed: true,
      data: {
        sets: [{ item_id: "squat", set: 1, weight, reps: 10 }],
        notes: "",
      },
    })),
    referrals: [],
    tickets: [],
    progress: [],
    assignments: [],
    invitations: [],
    notifications: [],
    settings: {
      id: "1",
      brand_name: "Jhon Mejía",
      tagline: "Hagamos que las cosas pasen.",
      ai_instructions: "Explica con claridad y motivación.",
      ai_daily_limit: 30,
      referral_reward: "Una semana adicional de asesoría",
      support_email: "",
    },
  };
}
