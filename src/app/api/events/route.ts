import { getProfile } from "@/lib/auth";
import { backendHeaders, backendUrl } from "@/lib/backend/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: Request) {
  const profile = await getProfile();
  if (!profile || profile.status !== "active")
    return new Response("Inicia sesión para continuar.", {
      status: 401,
      headers: { "cache-control": "no-store" },
    });
  try {
    const response = await fetch(backendUrl("/events"), {
      headers: await backendHeaders(),
      cache: "no-store",
      signal: request.signal,
    });
    if (!response.ok)
      return new Response("No se pudo conectar la actualización.", {
        status: 503,
      });
    return new Response(response.body, {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "private, no-store, no-transform",
        "x-accel-buffering": "no",
      },
    });
  } catch {
    return new Response("No se pudo conectar la actualización.", {
      status: 503,
    });
  }
}
