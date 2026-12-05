import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { configured, serverDb } from "./backend/server";
import type { Profile } from "./domain";
export const getProfile = cache(async () => {
  if (!configured()) return null;
  const db = await serverDb();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) return null;
  const result = await db
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (result.error?.status === 401) return null;
  if (result.error) throw new Error("No se pudo consultar tu perfil.");
  return result.data as Profile | null;
});
export async function requireProfile() {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (profile.status !== "active")
    redirect(
      "/login?error=Tu%20cuenta%20está%20pausada.%20Contacta%20con%20Jhon.",
    );
  if (profile.role === "client") {
    const db = await serverDb();
    const { data } = await db
      .from("clients")
      .select("status")
      .eq("user_id", profile.id)
      .maybeSingle();
    if (!data || data.status !== "active")
      redirect(
        "/login?error=Tu%20asesoría%20aún%20no%20está%20activa.%20Contacta%20con%20Jhon.",
      );
  }
  return profile;
}
export async function requireStaff() {
  const p = await requireProfile();
  if (p.role === "client")
    throw new Error("No tienes permiso para esta operación.");
  return p;
}
export const homeFor = (p: Profile) =>
  p.role === "superadmin"
    ? "/superadmin"
    : p.role === "coach"
      ? "/admin"
      : "/app";
