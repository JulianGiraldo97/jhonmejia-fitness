import { NextResponse, type NextRequest } from "next/server";
export function proxy(request: NextRequest) {
  // Optimistic redirect only. Server operations verify the live session and ownership.
  if (
    /^\/(app|admin|superadmin)(\/|$)/.test(request.nextUrl.pathname) &&
    !request.cookies.get("fitness_session")
  )
    return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}
export const config = {
  matcher: ["/app/:path*", "/admin/:path*", "/superadmin/:path*"],
};
