import { headers } from "next/headers";

import {
  DB_SCOPE_HEADER,
  TENANT_ID_HEADER,
  TENANT_SLUG_HEADER,
} from "./tenant-context";
import type { PlatformDatabase } from "./platform";
import { platformDb } from "./platform";
import { getTenantDb, getTenantDbByUrl } from "./registry";

type TapeEntry =
  | { kind: "get"; name: string }
  | { kind: "call"; args: unknown[] };

type AnyDb = Record<string, any>;

async function resolveActiveDb(): Promise<AnyDb> {
  const forcedScope = process.env.TENANT_DB_SCOPE;
  const forcedUrl = process.env.TENANT_BRANCH_DATABASE_URL;

  let requestHeaders: Headers | null = null;
  try {
    requestHeaders = await headers();
  } catch {
    // Scripts and background jobs do not have request headers; they default to
    // the platform branch unless an explicit tenant scope is supplied.
  }

  const scope = requestHeaders?.get(DB_SCOPE_HEADER) || forcedScope;
  const tenantId = requestHeaders?.get(TENANT_ID_HEADER) || process.env.TENANT_CONTEXT_TENANT_ID;
  const slug = requestHeaders?.get(TENANT_SLUG_HEADER) || process.env.TENANT_CONTEXT_SLUG;

  if (scope !== "tenant") return platformDb as unknown as AnyDb;

  if (!tenantId && !slug) {
    // A tenant-scoped request without a resolved tenant must never fall back to
    // the platform (main) branch.
    throw new Error("Tenant branch context is required");
  }

  if (forcedUrl) {
    // Explicit script/bootstrap routing. Runtime requests must resolve the
    // connection from signed tenant metadata instead.
    return getTenantDbByUrl(forcedUrl) as unknown as AnyDb;
  }
  return getTenantDb({ tenantId: tenantId || undefined, slug: slug || undefined }) as unknown as AnyDb;
}

/**
 * Drizzle builders are eagerly constructed, but selecting the Neon branch is
 * asynchronous. This proxy records the fluent call chain and replays it on the
 * correct connection only when the chain is awaited.
 */
function createLazyDb(): PlatformDatabase {
  function makeProxy(tape: TapeEntry[]): any {
    return new Proxy(function () {}, {
      get(_target, property) {
        if (property === "then") {
          return (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
            replay(tape).then(onFulfilled, onRejected);
        }
        if (property === "catch") {
          return (onRejected?: (reason: unknown) => unknown) => replay(tape).catch(onRejected);
        }
        if (property === "finally") {
          return (onFinally?: () => void) => replay(tape).finally(onFinally);
        }
        if (typeof property === "symbol") return undefined;
        return makeProxy([...tape, { kind: "get", name: String(property) }]);
      },
      apply(_target, _thisArg, args) {
        return makeProxy([...tape, { kind: "call", args }]);
      },
    });
  }

  async function replay(tape: TapeEntry[]) {
    let value: any = await resolveActiveDb();
    let receiver: any = value;
    for (const entry of tape) {
      if (entry.kind === "get") {
        receiver = value;
        value = value[entry.name];
      } else {
        value = value.call(receiver, ...entry.args);
      }
    }
    return value;
  }

  return makeProxy([]);
}

export const db = createLazyDb();

export async function getActiveDb() {
  return resolveActiveDb();
}
