import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const globalForEdgeJwt = globalThis as unknown as {
  __sevasetuEdgeDevSecret?: Uint8Array;
};

function getEdgeJwtSecret(): Uint8Array | null {
  const envSecret = process.env.JWT_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return new TextEncoder().encode(envSecret);
  }
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  if (!globalForEdgeJwt.__sevasetuEdgeDevSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    globalForEdgeJwt.__sevasetuEdgeDevSecret = bytes;
  }
  return globalForEdgeJwt.__sevasetuEdgeDevSecret;
}

const publicPaths = ["/", "/login", "/register"];

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)");
  response.headers.set(
    "Content-Security-Policy",
    "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'"
  );
  if (process.env.NODE_ENV === "production") {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Skip essential system paths to avoid recursion for the status API and block static assets
  if (
    pathname.startsWith("/api/system/maintenance") ||
    pathname.includes("_next") ||
    pathname.includes("favicon.ico") ||
    pathname.startsWith("/public")
  ) {
    return NextResponse.next();
  }

  // 2. Determine Maintenance State
  let maintenanceMode = false;
  try {
    const maintenanceRes = await fetch(new URL("/api/system/maintenance", request.url), {
      cache: "no-store",
    });
    if (maintenanceRes.ok) {
      const status = await maintenanceRes.json();
      maintenanceMode = Boolean(status.maintenanceMode);
    }
  } catch {
    // Allow access if maintenance endpoint is temporarily unreachable during startup
  }

  // 3. Authentication & Role Retrieval
  const token = request.cookies.get("sevasetu_token")?.value;
  let userRole = "";
  let isVerified = false;

  if (token) {
    const secret = getEdgeJwtSecret();
    if (!secret) {
      const response = NextResponse.redirect(new URL("/login", request.url));
      response.cookies.delete("sevasetu_token");
      return applySecurityHeaders(response);
    }

    try {
      const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
      userRole = payload.role as string;
      isVerified = payload.isVerified as boolean;
    } catch {
      const response = NextResponse.redirect(new URL("/login", request.url));
      response.cookies.delete("sevasetu_token");
      return applySecurityHeaders(response);
    }
  }

  // 4. Enforce Maintenance Mode
  const isAdmin = userRole === "ADMIN" || userRole === "SUPER_ADMIN";
  if (maintenanceMode && !isAdmin) {
    if (pathname !== "/maintenance") {
      return applySecurityHeaders(NextResponse.redirect(new URL("/maintenance", request.url)));
    }
    return applySecurityHeaders(NextResponse.next());
  }

  // 5. Autoredirect AWAY from maintenance page if it's turned off
  if (!maintenanceMode && pathname === "/maintenance") {
    return applySecurityHeaders(NextResponse.redirect(new URL("/", request.url)));
  }

  // 6. Handle Auth redirection for Guest/Public paths
  if (publicPaths.includes(pathname)) {
    if (token && userRole && isVerified) {
      return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
    }
    return applySecurityHeaders(NextResponse.next());
  }

  // 7. Enforce Auth for all other paths
  if (!token) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/login", request.url)));
  }

  // 8. Verification Check
  if (!isVerified) {
    if (!pathname.startsWith("/verify")) {
      return applySecurityHeaders(NextResponse.redirect(new URL("/verify", request.url)));
    }
  } else {
    if (pathname.startsWith("/verify")) {
      return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
    }
  }

  // 9. Role-Based Access Control (RBAC)
  if (pathname.startsWith("/admin") && !isAdmin) {
    return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
  }
  if (pathname.startsWith("/dept-head") && userRole !== "DEPT_HEAD") {
    return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
  }
  if (pathname.startsWith("/officer") && userRole !== "OFFICER") {
    return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
  }
  if (pathname.startsWith("/citizen") && userRole !== "CITIZEN") {
    return applySecurityHeaders(NextResponse.redirect(new URL(getDashboardPath(userRole), request.url)));
  }

  return applySecurityHeaders(NextResponse.next());
}

function getDashboardPath(role: string): string {
  switch (role) {
    case "SUPER_ADMIN":
    case "ADMIN":
      return "/admin/dashboard";
    case "DEPT_HEAD":
      return "/dept-head/dashboard";
    case "OFFICER":
      return "/officer/dashboard";
    case "CITIZEN":
    default:
      return "/citizen/dashboard";
  }
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*|public).*)",
  ],
};
