import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

import { proxy } from "@/proxy";
import {
  buildTenantLoginUrl,
  getResolvedTenantLoginPath,
  getTenantLoginPath,
} from "@/lib/tenant-routing";
import { DB_SCOPE_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant-db/tenant-context";

process.env.NEXT_PUBLIC_ROOT_DOMAIN = "joanhealth.tech";

function request(url: string, host: string) {
  return new NextRequest(url, { headers: { host } });
}

test("a tenant subdomain /login rewrites to that tenant's role login", async () => {
  const response = await proxy(
    request("https://joan-e2e.joanhealth.tech/login", "joan-e2e.joanhealth.tech"),
  );
  assert.equal(
    response.headers.get("x-middleware-rewrite"),
    "https://joan-e2e.joanhealth.tech/tenant/joan-e2e/login",
  );
});

test("the root domain /login is not rewritten to any tenant", async () => {
  const response = await proxy(request("https://joanhealth.tech/login", "joanhealth.tech"));
  assert.equal(response.headers.get("x-middleware-rewrite"), null);
});

test("tenant login paths stay tenant-scoped", () => {
  assert.equal(getTenantLoginPath("joan-e2e", "joan-e2e.joanhealth.tech"), "/login");
  assert.equal(getTenantLoginPath("joan-e2e", "joanhealth.tech"), "/tenant-login/joan-e2e");
  assert.match(buildTenantLoginUrl("joan-e2e", { role: "doctor" }), /^https:\/\/joan-e2e\.joanhealth\.tech\/login\?role=doctor$/);
});

test("signed-out routing never falls back to the removed global login", () => {
  assert.equal(getResolvedTenantLoginPath("/super-admin", "joanhealth.tech", null, "super_admin"), "/master");
  assert.equal(getResolvedTenantLoginPath("/", "joanhealth.tech", null, "hospital_admin"), "/");
  assert.equal(
    getResolvedTenantLoginPath("/tenant/joan-e2e/admin", "joanhealth.tech", null, "hospital_admin"),
    "/tenant-login/joan-e2e",
  );
});

test("the tenant registry route stays platform-scoped", async () => {
  const response = await proxy(
    request("https://joanhealth.tech/api/tenants/joan-e2e", "joanhealth.tech"),
  );
  assert.equal(response.headers.get(`x-middleware-request-${DB_SCOPE_HEADER}`), "platform");
  assert.equal(response.headers.get(`x-middleware-request-${TENANT_SLUG_HEADER}`), null);
});
