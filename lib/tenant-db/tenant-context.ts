/**
 * Signed tenant routing hint.
 *
 * This value is never an authorization decision. It only tells the server
 * which Neon branch to select for tenant-owned queries. Every route still has
 * to validate the Better Auth session and app-user membership server-side.
 */

export const TENANT_CONTEXT_COOKIE = "joan_tenant_context";
export const TENANT_CONTEXT_HEADER = "x-joan-tenant-context";
export const DB_SCOPE_HEADER = "x-joan-db-scope";
export const TENANT_ID_HEADER = "x-joan-tenant-id";
export const TENANT_SLUG_HEADER = "x-joan-tenant-slug";

const encoder = new TextEncoder();
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

function base64UrlEncode(input: Uint8Array | string) {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export type TenantContext = {
  v: 1;
  tenantId: string;
  slug: string;
  userId: string;
  exp: number;
};

export async function signTenantContext(input: {
  tenantId: string;
  slug: string;
  userId?: string | null;
  secret?: string | null;
}): Promise<string> {
  const secret = input.secret || process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required to sign tenant context");

  const payload: TenantContext = {
    v: 1,
    tenantId: input.tenantId,
    slug: input.slug,
    userId: input.userId || "",
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  const data = base64UrlEncode(JSON.stringify(payload));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(data));
  return `${data}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifyTenantContext(
  value: string | null | undefined,
  secretOverride?: string | null,
): Promise<TenantContext | null> {
  if (!value) return null;
  const secret = secretOverride || process.env.BETTER_AUTH_SECRET;
  if (!secret) return null;

  const [data, signature] = value.split(".");
  if (!data || !signature) return null;

  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      toArrayBuffer(base64UrlDecode(signature)),
      encoder.encode(data),
    );
    if (!valid) return null;

    const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(data))) as Partial<TenantContext>;
    if (
      parsed.v !== 1 ||
      typeof parsed.tenantId !== "string" ||
      typeof parsed.slug !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      v: 1,
      tenantId: parsed.tenantId,
      slug: parsed.slug,
      userId: typeof parsed.userId === "string" ? parsed.userId : "",
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function tenantContextCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  };
}

export function clearTenantContextCookie() {
  return {
    name: TENANT_CONTEXT_COOKIE,
    value: "",
    options: { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 },
  };
}
