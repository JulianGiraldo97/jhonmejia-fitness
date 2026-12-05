export const tables = [
  "profiles",
  "clients",
  "library_items",
  "academy_assignments",
  "plans",
  "activity_logs",
  "measurements",
  "check_ins",
  "coach_notes",
  "messages",
  "ai_conversations",
  "ai_messages",
  "payments",
  "referrals",
  "support_tickets",
  "files",
  "academy_progress",
  "notifications",
  "invitations",
  "app_settings",
] as const;
export type Table = (typeof tables)[number];
export const jsonColumns = new Set(["details", "data"]);
export const booleanColumns = new Set([
  "active",
  "published",
  "completed",
  "favorite",
  "watched",
]);
