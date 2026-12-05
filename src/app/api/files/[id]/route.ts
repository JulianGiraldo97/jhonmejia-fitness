import { NextResponse } from "next/server";
import { getProfile } from "@/lib/auth";
import { signedFile } from "@/app/actions";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getProfile()))
    return new Response("Inicia sesión para consultar este archivo.", {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    });
  const { id } = await params;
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
