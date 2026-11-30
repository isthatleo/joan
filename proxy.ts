import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  DB_SCOPE_HEADER,
  TENANT_CONTEXT_COOKIE,
  TENANT_ID_HEADER,
  TENANT_SLUG_HEADER,
  verifyTenantContext,
} from "@/lib/tenant-db/tenant-context";

const LEGACY_TENANT_COOKIE = "x-tenant-slug";

/**
 * Request routing hint only. Authorization never comes from these headers:
 * every route still resolves the Better Auth session and app-user membership
 * against the selected branch. The tenant id is taken from the signed cookie
 * only when it matches the tenant being routed to.
 */
export async function proxy(request: NextRequest) {
  const hostname = request.headers.get("host") || "";
  const url = request.nextUrl.clone();
  const pathname = url.pathname;
  const subdomain = getSubdomain(hostname);

  // There is no global /login. On a tenant subdomain, /login is the tenant's
  // own role picker and must be rewritten like any other tenant page; on the
  // root domain it is a platform path (and intentionally has no route).
  const tenantLoginOnSubdomain = pathname === "/login" && Boolean(subdomain);
  const platformRequest = isPlatformPath(pathname) && !tenantLoginOnSubdomain;
  const signed = await verifyTenantContext(request.cookies.get(TENANT_CONTEXT_COOKIE)?.value).catch(() => null);

  let tenantSlug: string | null = null;
  let tenantId: string | null = null;

  if (!platformRequest) {
    const pathSlug = extractTenantSlug(pathname);
    const cookieSlug = request.cookies.get(LEGACY_TENANT_COOKIE)?.value || null;
    const subdomain = getSubdomain(hostname);

    // An explicit path or the request host outranks a stale signed cookie.
    tenantSlug = normalizeSlug(pathSlug || subdomain || signed?.slug || cookieSlug);
    if (signed && (!tenantSlug || signed.slug === tenantSlug)) {
      tenantId = signed.tenantId || null;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(DB_SCOPE_HEADER);
  requestHeaders.delete(TENANT_ID_HEADER);
  requestHeaders.delete(TENANT_SLUG_HEADER);

  if (tenantSlug) {
    requestHeaders.set(DB_SCOPE_HEADER, "tenant");
    requestHeaders.set(TENANT_SLUG_HEADER, tenantSlug);
    if (tenantId) requestHeaders.set(TENANT_ID_HEADER, tenantId);
  } else {
    requestHeaders.set(DB_SCOPE_HEADER, "platform");
  }

  let response: NextResponse;
  if (
    subdomain &&
    !platformRequest &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/_next/") &&
    !pathname.startsWith("/favicon.ico") &&
    !pathname.startsWith("/assets/") &&
    !pathname.includes(".")
  ) {
    const path = pathname === "/" ? "/login" : pathname;
    url.pathname = `/tenant/${subdomain}${path}`;
    response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  // A platform session must never inherit a stale tenant branch selection.
  // Handlers that intentionally issue a fresh signed context are exempt so the
  // middleware does not overwrite their Set-Cookie with a deletion.
  if (
    platformRequest &&
    !refreshesTenantContext(pathname) &&
    request.cookies.has(TENANT_CONTEXT_COOKIE)
  ) {
    response.cookies.set({ name: TENANT_CONTEXT_COOKIE, value: "", path: "/", maxAge: 0 });
  }

  return response;
}

function normalizeSlug(value?: string | null): string | null {
  if (!value) return null;
  try {
    const decoded = decodeURIComponent(value).trim().toLowerCase();
    return decoded || null;
  } catch {
    return value.trim().toLowerCase() || null;
  }
}

function extractTenantSlug(pathname: string): string | null {
  const match =
    pathname.match(/^\/(?:api\/)?tenant(?:s)?\/([^/]+)/i) ||
    pathname.match(/^\/tenant-login\/([^/]+)/i);
  if (!match?.[1]) return null;
  const slug = normalizeSlug(match[1]);
  return slug && slug !== "provision" ? slug : null;
}

function refreshesTenantContext(pathname: string): boolean {
  return (
    pathname === "/api/auth/role" ||
    pathname === "/api/auth/bootstrap" ||
    pathname.startsWith("/api/tenants/provision")
  );
}

function isPlatformPath(pathname: string): boolean {
  // Identity, platform administration and provisioning never read tenant-owned
  // rows from a tenant branch. Their own handlers use platformDb explicitly.
  if (pathname.startsWith("/api/auth/") || pathname === "/api/auth") return true;
  if (pathname.startsWith("/api/super-admin/")) return true;
  if (pathname.startsWith("/super-admin")) return true;
  if (pathname.startsWith("/master")) return true;
  if (pathname.startsWith("/api/tenants/provision")) return true;
  if (pathname === "/api/tenants") return true;
  // The registry CRUD route at /api/tenants/[slug] manages platform rows. The
  // slug in its path names the tenant being administered, not a request-scoped
  // branch; routing it to that branch would delete metadata from the wrong DB.
  if (/^\/api\/tenants\/[^/]+\/?$/.test(pathname)) return true;
  if (pathname.startsWith("/api/platform/")) return true;
  if (pathname.startsWith("/docs")) return true;
  if (pathname.startsWith("/contact")) return true;
  // /login is platform-only here; proxy() special-cases tenant subdomains so
  // tenant.joanhealth.tech/login reaches /tenant/<slug>/login instead.
  if (pathname.startsWith("/login")) return true;
  return false;
}

function getSubdomain(hostname: string): string | null {
  const host = hostname.split(":")[0].toLowerCase();

  if (host.endsWith(".localhost")) {
    const parts = host.split(".");
    if (parts.length >= 2) {
      return parts[0].toLowerCase();
    }
  }

  const productionDomains = getProductionDomains();

  for (const domain of productionDomains) {
    if (host.endsWith(`.${domain}`)) {
      const subdomain = host.replace(`.${domain}`, "");
      if (subdomain && subdomain !== "www") {
        return subdomain.toLowerCase();
      }
    }
  }

  return null;
}

function getProductionDomains() {
  const configured = [
    process.env.NEXT_PUBLIC_ROOT_DOMAIN,
    process.env.ROOT_DOMAIN,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    "joan.com",
    "joan.vercel.app",
    "joan-production.com",
  ];

  return configured
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, ""))
    .filter(Boolean);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets).*)"],
};
