import { NextResponse } from "next/server";
import { configured, serverDb, sessionCookie, sessionOptions } from "@/lib/backend/server";
import { safeNext } from "@/lib/domain";
export async function GET(request: Request) {
  if (!configured())
    return NextResponse.redirect(
      new URL(
        "/login?error=La%20plataforma%20todavía%20no%20está%20disponible.",
        request.url,
      ),
    );
  const params = new URL(request.url).searchParams,
    db = await serverDb();
  const hash = params.get("token_hash"), type = params.get("type");
  if (hash && type && ["invite", "recovery"].includes(type)) {
    const { data } = await db.auth.verifyOtp({
      token_hash: hash,
      type,
    });
    if (data) {
      const response = NextResponse.redirect(new URL(safeNext(params.get("next")), request.url));
      response.cookies.set(sessionCookie, data.token, sessionOptions(new URL(request.url).origin));
      response.headers.set("cache-control", "no-store");
      response.headers.set("referrer-policy", "no-referrer");
      return response;
    }
  }
  return NextResponse.redirect(
    new URL("/login?error=El%20enlace%20no%20es%20válido%20o%20ha%20caducado.", request.url),
  );
}
