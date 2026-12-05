import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { configured, serverDb } from "@/lib/supabase/server";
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
  if (
    hash &&
    type &&
    ["invite", "recovery", "email", "magiclink"].includes(type)
  ) {
    const { error } = await db.auth.verifyOtp({
      token_hash: hash,
      type: type as EmailOtpType,
    });
    success = !error;
  } else if (code) {
    const { error } = await db.auth.exchangeCodeForSession(code);
    success = !error;
  }
  return NextResponse.redirect(
    new URL(
      success
        ? safeNext(params.get("next"))
        : "/login?error=El%20enlace%20no%20es%20válido%20o%20ha%20caducado.",
      request.url,
    ),
  );
}
