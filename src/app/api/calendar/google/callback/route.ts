import { NextResponse } from "next/server";
import { serverDb } from "@/lib/backend/server";
import { getProfile } from "@/lib/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const profile = await getProfile();
  if (!profile || profile.role !== "coach" || profile.status !== "active")
    return NextResponse.redirect(new URL("/login", url));
  const status = new URL("/admin/agenda", url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  let connected = false;
  if (code && state) {
    const { error } = await (
      await serverDb()
    ).call("/agenda/google-finish", { code, state });
    connected = !error;
  }
  status.searchParams.set("calendar", connected ? "connected" : "error");
  return NextResponse.redirect(status, {
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
