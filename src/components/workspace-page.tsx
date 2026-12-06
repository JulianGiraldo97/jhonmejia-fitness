import { notFound, redirect } from "next/navigation";
import { requireProfile, homeFor } from "@/lib/auth";
import { loadWorkspace } from "@/lib/data";
import { Shell } from "./shell";
import { Dashboard } from "./dashboard";
import { DailyPlan } from "./daily-plan";
import {
  ClientList,
  ClientDetail,
  Progress,
  Photos,
  FollowUp,
  Library,
  Payments,
  Referrals,
  Support,
  ProfilePage,
  SettingsPage,
  Administrators,
} from "./modules";
import { ChatPage } from "./chat";
import { Agenda } from "./agenda";
import { serverDb } from "@/lib/backend/server";
import type { AgendaData } from "@/lib/coaching";
const clientSections = [
  "",
  "entrenamiento",
  "alimentacion",
  "progreso",
  "fotos",
  "seguimiento",
  "agenda",
  "academia",
  "referidos",
  "pagos",
  "mensajes",
  "chat",
  "perfil",
  "soporte",
];
const staffSections = [
  ...clientSections,
  "asesorados",
  "ejercicios",
  "configuracion",
  "administradores",
];
export async function WorkspacePage({
  area,
  slug,
  search,
}: {
  area: "app" | "admin" | "superadmin";
  slug: string[];
  search: { cliente?: string; q?: string; entrenador?: string; calendar?: string };
}) {
  const profile = await requireProfile();
  if (area === "app" && profile.role !== "client") redirect(homeFor(profile));
  if (area === "admin" && profile.role === "client") redirect("/app");
  if (area === "superadmin" && profile.role !== "superadmin")
    redirect(homeFor(profile));
  const section = slug[0] || "";
  if (
    !(profile.role === "client" ? clientSections : staffSections).includes(
      section,
    ) ||
    slug.length > 2 ||
    (slug.length === 2 && section !== "asesorados") ||
    (section === "administradores" && profile.role !== "superadmin")
  )
    notFound();
  const id = slug[1] || search.cliente;
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await loadWorkspace(profile, section, id),
    base = `/${area}`,
    staff = profile.role !== "client";
  const client = staff
    ? data.clients.find((c) => c.id === id)
    : data.clients[0];
  if (id && !client) notFound();
  let content;
  switch (section) {
    case "":
      content = <Dashboard data={data} base={base} />;
      break;
    case "asesorados":
      content =
        slug[1] && client ? (
          <ClientDetail data={data} client={client} base={base} />
        ) : (
          <ClientList key={search.q} data={data} base={base} initialQuery={search.q} />
        );
      break;
    case "entrenamiento":
    case "alimentacion":
      content = (
        <DailyPlan
          data={data}
          kind={section === "entrenamiento" ? "training" : "nutrition"}
          selectedClient={id}
        />
      );
      break;
    case "agenda": {
      const coachId = search.entrenador;
      if (coachId && !/^[0-9a-f-]{36}$/i.test(coachId)) notFound();
      const result = await (await serverDb()).call<AgendaData>("/agenda/view", { coachId });
      content = result.error
        ? <section className="card"><h1>Agenda</h1><p role="status">{result.error.message}</p></section>
        : <Agenda data={result.data} calendarStatus={search.calendar} base={base} staff={staff} />;
      break;
    }
    case "progreso":
      content = <Progress data={data} client={client} />;
      break;
    case "fotos":
      content = <Photos data={data} client={client} />;
      break;
    case "seguimiento":
      content = <FollowUp data={data} client={client} />;
      break;
    case "academia":
    case "ejercicios":
      content = (
        <Library
          data={data}
          kind={section === "academia" ? "academy" : "exercise"}
        />
      );
      break;
    case "pagos":
      content = <Payments data={data} client={client} />;
      break;
    case "referidos":
      content = <Referrals data={data} client={client} />;
      break;
    case "soporte":
      content = <Support data={data} client={client} />;
      break;
    case "perfil":
      content = <ProfilePage data={data} />;
      break;
    case "configuracion":
      content = <SettingsPage data={data} />;
      break;
    case "administradores":
      content = <Administrators data={data} />;
      break;
    case "mensajes":
    case "chat":
      content = (
        <ChatPage
          data={data}
          client={client}
          ai={section === "chat"}
          base={base}
        />
      );
      break;
    default:
      notFound();
  }
  return (
    <Shell
      profile={profile}
      brandName={String(data.settings.brand_name || "Jhon Mejía")}
      notifications={data.notifications}
      unread={
        data.messages.filter((m) => !m.read_at && m.sender_id !== profile.id)
          .length
      }
    >
      {content}
    </Shell>
  );
}
