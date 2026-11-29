import crypto from "node:crypto";

export type SignedWebhook = {
  body: string;
  headers: Record<string, string>;
};

function normalizeDomain(value: string) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^[^@]*@/, "")
    .replace(/:\d+$/, "")
    .replace(/\/.*$/, "")
    .replace(/^\./, "");
}

export function validateProvisioningWebhookUrl(
  rawUrl: string,
  allowedDomains: readonly string[] = [],
): string | null {
  let url: URL;
  try {
    url = new URL(String(rawUrl || "").trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;

  const hostname = url.hostname.toLowerCase();
  const domains = allowedDomains.map(normalizeDomain).filter(Boolean);
  if (domains.length > 0) {
    const allowed = domains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
    if (!allowed) return null;
  }
  return url.toString();
}

export function buildSignedProvisioningWebhook(
  payload: Record<string, unknown>,
  signingSecret: string,
): SignedWebhook {
  const body = JSON.stringify(payload);
  const timestamp = new Date().toISOString();
  const signature = crypto
    .createHmac("sha256", signingSecret)
    .update(`${timestamp}.${body}`)
    .digest("hex");

  return {
    body,
    headers: {
      "Content-Type": "application/json",
      "x-joan-event": String(payload.event || "tenant.provisioned"),
      "x-joan-timestamp": timestamp,
      "x-joan-signature": `sha256=${signature}`,
    },
  };
}
