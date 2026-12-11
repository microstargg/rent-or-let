import { NextRequest, NextResponse } from "next/server";
import { AGENCY_SLUG_HEADER } from "@repo/config/host";
import { getAgencyBySlug, resolveAgencySlug } from "@repo/config/runtime";
import { getAuthForAgency } from "@/lib/auth/factory";
import {
  DEMO_ACCESS_COOKIE,
  DEMO_ACCESS_PATH,
  hasDemoAccess,
  isDemoAccessExempt,
} from "@/lib/demo/access";
import { isDemoAgencySlug } from "@/lib/demo/constants";

const PUBLIC_PREFIXES = [
  "/login",
  "/sign-up",
  "/accept-invite",
  "/accept-landlord-invite",
  "/accept-staff-invite",
  "/sign/",
  "/api/",
  "/_next",
  "/agencies/",
];

const AUTH_REQUIRED_PREFIXES = [
  "/portal",
  "/landlord-portal",
  "/auth/continue",
  "/properties",
  "/landlords",
  "/renters",
  "/tenancies",
  "/finance",
  "/compliance",
  "/lifecycle",
  "/pets",
  "/enquiries",
  "/applications",
  "/tickets",
  "/jobs",
  "/contractors",
  "/inspections",
  "/complaints",
  "/portals",
  "/settings",
  "/reports",
  "/updates",
  "/no-access",
];

export default async function middleware(request: NextRequest) {
  const slug = resolveAgencySlug(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    request.headers.get(AGENCY_SLUG_HEADER)
  );

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(AGENCY_SLUG_HEADER, slug);
  const requestWithSlug = new NextRequest(request, { headers: requestHeaders });
  const { pathname } = request.nextUrl;

  // The demo is invite-only: everything sits behind a shared access code.
  // Vercel previews skip it; they are already behind Vercel's own login.
  if (
    process.env.VERCEL_ENV !== "preview" &&
    isDemoAgencySlug(slug) &&
    !isDemoAccessExempt(pathname) &&
    !(await hasDemoAccess(request.cookies.get(DEMO_ACCESS_COOKIE)?.value))
  ) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Access code required" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = DEMO_ACCESS_PATH;
    url.search = "";
    if (pathname !== "/" || request.nextUrl.search) {
      url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    }
    return NextResponse.redirect(url);
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/admin" ? "/" : pathname.slice("/admin".length) || "/";
    const redirectResponse = NextResponse.redirect(url);
    redirectResponse.headers.set(AGENCY_SLUG_HEADER, slug);
    return redirectResponse;
  }

  const isPublic = PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.svg" ||
    pathname === "/apple-icon.svg" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js";

  const needsAuth =
    pathname === "/" ||
    AUTH_REQUIRED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  // Server actions (POST with a Next-Action header, e.g. Sign out) check the session
  // themselves. Neon Auth's middleware can't check them: for a POST it skips its
  // session cache and re-posts the form body to get-session, which fails, so it
  // redirects to /login and the browser gets an HTML page instead of an action
  // result ("An unexpected response was received from the server").
  const isServerAction = request.method === "POST" && request.headers.has("next-action");

  if (!isPublic && needsAuth && !isServerAction) {
    const agency = getAgencyBySlug(slug);
    const auth = getAuthForAgency(agency);
    return auth.middleware({ loginUrl: "/login" })(requestWithSlug);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set(AGENCY_SLUG_HEADER, slug);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
