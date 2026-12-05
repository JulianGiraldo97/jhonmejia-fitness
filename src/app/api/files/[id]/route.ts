import { NextResponse } from "next/server";
import { getProfile } from "@/lib/auth";
import { backendHeaders, backendFetch, serverDb } from "@/lib/backend/server";
import { signedFile } from "@/app/actions";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const profile = await getProfile();
  if (!profile)
    return new Response("Inicia sesión para consultar este archivo.", {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    });
  const { id } = await params;
  if (new URL(request.url).searchParams.get("extract") === "1") {
    if (profile.role === "client" || profile.status !== "active")
      return new Response("No tienes acceso.", { status: 403 });
    const { data } = await (await serverDb()).from("files").select("path,kind,plan_id").eq("id", id).single();
    if (!data?.plan_id || data.kind !== "pdf")
      return new Response("Documento no disponible.", { status: 404 });
    const result = await backendFetch("/storage/plan-pdf", {
      method: "POST", headers: { ...await backendHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ path: data.path }), signal: request.signal, cache: "no-store",
    });
    if (!result.ok) return new Response("Documento no disponible.", { status: result.status });
    return new Response(result.body, {
      headers: { "content-type": "application/pdf", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    });
  }
  const result = await signedFile(id);
  if (!result.ok || !result.url)
    return new Response("Archivo no disponible.", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  return NextResponse.redirect(result.url, {
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
