import { NextResponse, type NextRequest } from "next/server";
import { configured, serverDb } from "@/lib/backend/server";
import { safeNext } from "@/lib/domain";
export async function GET(request: NextRequest) {
  if (!configured())
    return NextResponse.redirect(
      new URL(
        "/login?error=La%20plataforma%20todavía%20no%20está%20disponible.",
        request.url,
      ),
    );
  const params = request.nextUrl.searchParams,
    db = await serverDb();
  const hash = params.get("token_hash"),
    type = params.get("type"),
    code = params.get("code");
  let success = false;
  if (hash && type && ["invite", "recovery"].includes(type)) {
    const { error } = await db.auth.verifyOtp({
      token_hash: hash,
      type,
    });
    success = !error;
  }
  void code;
  return NextResponse.redirect(
    new URL(
      success
        ? safeNext(params.get("next"))
        : "/login?error=El%20enlace%20no%20es%20válido%20o%20ha%20caducado.",
      request.url,
    ),
  );
}
