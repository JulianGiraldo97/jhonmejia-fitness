import "server-only";
import type { PaymentHistory, PlanDocument, ProgressEntry } from "./coaching";
import { serverDb } from "./backend/server";
import { dayInZone, monday, type Workspace, type Profile } from "./domain";
export async function loadWorkspace(
  profile: Profile,
  section: string,
  clientId?: string,
): Promise<Workspace> {
  const db = await serverDb();
  async function rows(table: string, filter?: [string, string]) {
    let page = 0;
    const all: unknown[] = [];
    for (;;) {
      let q = db
        .from(table)
        .select(
          table === "messages" && section !== "mensajes"
            ? "id,client_id,sender_id,read_at,created_at"
            : "*",
        )
        .order("id")
        .range(page * 1000, (page + 1) * 1000 - 1);
      if (table === "files" && (section === "fotos" || section === "progreso"))
        q = q.eq("kind", "photo");
      if (filter)
        q =
          table === "files"
            ? q.or(`client_id.eq.${filter[1]},library_id.not.is.null`)
            : q.eq(filter[0], filter[1]);
      if (table === "messages" && section !== "mensajes")
        q = q.is("read_at", null).neq("sender_id", profile.id);
      if (table === "plans" && section === "")
        q = q.or(
          `active.eq.true,superseded_on.gt.${monday(dayInZone(profile.timezone))}`,
        );
      if (table === "activity_logs" && section === "")
        q = q.gte("day", monday(dayInZone(profile.timezone)));
      if (table === "check_ins" && section === "")
        q = q.is("reviewed_at", null);
      const result = await q;
      if (result.error)
        throw new Error(`No se pudo cargar ${table}. Inténtalo de nuevo.`);
      all.push(...result.data);
      if (result.data.length < 1000) break;
      page++;
    }
    return all;
  }
  const clients = (await rows("clients")) as Workspace["clients"];
  const target = profile.role === "client" ? clients[0]?.id : clientId;
  const filter: [string, string] | undefined = target
    ? ["client_id", target]
    : undefined;
  const tables = {
    profiles: "profiles",
    library: "library_items",
    plans: "plans",
    logs: "activity_logs",
    measurements: "measurements",
    files: "files",
    checkIns: "check_ins",
    notes: "coach_notes",
    payments: "payments",
    referrals: "referrals",
    tickets: "support_tickets",
    notifications: "notifications",
    progress: "academy_progress",
    assignments: "academy_assignments",
    invitations: "invitations",
  };
  const needed: Record<string, boolean> = {
    profiles: true,
    library: [
      "asesorados",
      "entrenamiento",
      "alimentacion",
      "ejercicios",
      "academia",
    ].includes(section),
    plans: [
      "",
      "asesorados",
      "entrenamiento",
      "alimentacion",
      "progreso",
    ].includes(section),
    logs:
      ["entrenamiento", "alimentacion", "progreso"].includes(section) ||
      (section === "" && profile.role === "client"),
    measurements:
      section === "progreso" || (section === "" && profile.role === "client"),
    files: [
      "entrenamiento",
      "alimentacion",
      "ejercicios",
      "academia",
      "fotos",
      "progreso",
      "pagos",
    ].includes(section),
    checkIns: ["", "seguimiento"].includes(section),
    notes:
      section === "asesorados" &&
      Boolean(clientId) &&
      profile.role !== "client",
    payments: ["", "pagos"].includes(section),
    referrals: section === "referidos",
    tickets: section === "soporte",
    notifications: true,
    progress: section === "academia",
    assignments: section === "academia",
    invitations: section === "administradores",
  };
  const messagesPromise = rows(
    "messages",
    section === "mensajes" ? filter : undefined,
  );
  const conversationsPromise =
    section === "chat" && target
      ? rows("ai_conversations", filter)
      : Promise.resolve([]);
  const settingsPromise = db
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .single();
  const entriesPromise = Promise.all(
    Object.entries(tables).map(async ([key, table]) => [
      key,
      needed[key]
        ? await rows(
            table,
            ["profiles", "library", "notifications", "invitations"].includes(
              key,
            )
              ? undefined
              : filter,
          )
        : [],
    ]),
  );
  const monthlyPromise = target && (section === "progreso" || section === "fotos" || section === "")
    ? db.call<ProgressEntry[]>("/progress/list", { clientId: target })
    : null;
  const documentsPromise = target && ["entrenamiento", "alimentacion"].includes(section)
    ? db.call<Record<string, PlanDocument>>("/documents/list", { clientId: target })
    : null;
  const paymentHistoryPromise = section === "pagos"
    ? db.call<PaymentHistory>("/payments/history", { clientId: target })
    : null;
  const [entries, messages, aiConversations, settingsResult, monthlyResult, documentsResult, paymentHistory] =
    await Promise.all([
      entriesPromise,
      messagesPromise,
      conversationsPromise,
      settingsPromise,
      monthlyPromise,
      documentsPromise,
      paymentHistoryPromise,
    ]);
  // Chat transcripts are fetched only when the chat is opened.
  const conversationId = (aiConversations as Workspace["aiConversations"])[0]
    ?.id;
  const aiMessages =
    section === "chat" && target && conversationId
      ? await rows("ai_messages", ["conversation_id", conversationId])
      : [];
  const { data: settings, error } = settingsResult;
  if (error) throw new Error("No se pudo cargar la configuración.");
  if (monthlyResult?.error || documentsResult?.error)
    throw new Error("No se pudieron cargar los archivos o el seguimiento.");
  if (paymentHistory?.error)
    throw new Error("No se pudo cargar el historial de pagos.");
  const data = {
    monthlyProgress: monthlyResult?.data || [],
    planDocuments: documentsResult?.data || {},
    paymentHistory: paymentHistory?.data ?? undefined,
    profile,
    clients,
    messages,
    aiConversations,
    aiMessages,
    settings,
    ...Object.fromEntries(entries),
  } as Workspace;
  for (const key of [
    "messages",
    "aiMessages",
    "measurements",
    "files",
    "checkIns",
    "notes",
    "payments",
    "notifications",
    "invitations",
  ] as const)
    data[key].sort((a, b) =>
      String(b.created_at || b.id).localeCompare(String(a.created_at || a.id)),
    );
  data.plans.sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  return data;
}
