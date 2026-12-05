// Installed temporarily by start-e2e.mjs; never present in production source.
import { notFound } from "next/navigation";
import { fixture } from "@tests/fixtures";
import { Shell } from "@/components/shell";
import { Dashboard } from "@/components/dashboard";
import { DailyPlan } from "@/components/daily-plan";
import {
  ClientList,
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
} from "@/components/modules";
import { ChatPage } from "@/components/chat";
export default async function Preview({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; section?: string }>;
}) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.FITNESS_E2E_PREVIEW !== "1"
  )
    notFound();
  const params = await searchParams,
    role =
      params.role === "coach"
        ? "coach"
        : params.role === "superadmin"
          ? "superadmin"
          : "client";
  const data = fixture(role),
    client = data.clients[0],
    base =
      role === "client" ? "/app" : role === "coach" ? "/admin" : "/superadmin";
  let content;
  switch (params.section) {
    case "clients":
      content = <ClientList data={data} base={base} />;
      break;
    case "training":
      content = (
        <DailyPlan
          data={data}
          kind="training"
          selectedClient={role === "client" ? undefined : client.id}
        />
      );
      break;
    case "nutrition":
      content = (
        <DailyPlan
          data={data}
          kind="nutrition"
          selectedClient={role === "client" ? undefined : client.id}
        />
      );
      break;
    case "progress":
      content = <Progress data={data} client={client} />;
      break;
    case "photos":
      content = <Photos data={data} client={client} />;
      break;
    case "followup":
      content = <FollowUp data={data} client={client} />;
      break;
    case "academy":
      content = <Library data={data} kind="academy" />;
      break;
    case "payments":
      content = <Payments data={data} client={client} />;
      break;
    case "referrals":
      content = <Referrals data={data} client={client} />;
      break;
    case "support":
      content = <Support data={data} client={client} />;
      break;
    case "profile":
      content = <ProfilePage data={data} />;
      break;
    case "settings":
      content = <SettingsPage data={data} />;
      break;
    case "administrators":
      content = <Administrators data={data} />;
      break;
    case "ai":
      content = <ChatPage data={data} client={client} ai base={base} />;
      break;
    default:
      content = <Dashboard data={data} base={base} />;
  }
  return (
    <Shell profile={data.profile} notifications={[]} unread={0}>
      {content}
    </Shell>
  );
}
