/**
 * Backwards-compatible import path for older route handlers.
 *
 * Better Auth identity/session rows are owned by the platform main branch, so
 * every caller must use the canonical instance. Tenant data authorization stays
 * in the route handlers and is resolved from the verified session user.
 */
export { auth } from "@/lib/auth";
