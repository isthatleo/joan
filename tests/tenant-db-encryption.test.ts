import assert from "node:assert/strict";
import test from "node:test";

import { decryptTenantSecret, encryptTenantSecret } from "../lib/tenant-db/registry";

test("tenant URL metadata remains readable after the encryption secret changes", () => {
  const original = {
    TENANT_DB_ENCRYPTION_KEY: process.env.TENANT_DB_ENCRYPTION_KEY,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
  };

  try {
    delete process.env.TENANT_DB_ENCRYPTION_KEY;
    delete process.env.BETTER_AUTH_SECRET;
    process.env.DATABASE_URL = "postgresql://legacy-main-key";
    const encrypted = encryptTenantSecret("postgresql://tenant-branch-url");

    // Production has a BETTER_AUTH_SECRET but still exposes the same
    // DATABASE_URL that was used when the metadata was originally encrypted.
    process.env.BETTER_AUTH_SECRET = "current-platform-key";
    assert.equal(decryptTenantSecret(encrypted), "postgresql://tenant-branch-url");

    process.env.BETTER_AUTH_SECRET = "a-different-platform-key";
    process.env.DATABASE_URL = "postgresql://unrelated-main-key";
    assert.throws(() => decryptTenantSecret(encrypted));
  } finally {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
