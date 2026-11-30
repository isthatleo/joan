import type { EmailCategory } from "./theme";
import { categorySpec, mix, readableInkOn, softLine, softTint, inkTint, TONE, type ToneName, type ToneSpec } from "./theme";

const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function emailBaseUrl() {
  const configured =
    process.env.EMAIL_ASSET_BASE_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL;
  if (configured?.trim()) return configured.trim().replace(/\/+$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return process.env.NODE_ENV === "production" ? "https://joanhealth.tech" : "http://localhost:3000";
}

function buildPortalUrl(slug: string, base: string): string {
  const root = new URL(base);
  if (root.hostname === "localhost" || root.hostname === "127.0.0.1") {
    const host = root.hostname === "localhost" ? `${slug}.localhost` : "localhost";
    return `${root.protocol}//${host}${root.port ? `:${root.port}` : ""}/tenant/${slug}`;
  }
  return `${root.protocol}//${slug}.${root.hostname}`;
}

/**
 * Templates append the canonical sign-in path themselves. Callers may supply
 * either a portal root or a full tenant login URL, so normalize both to the
 * root to avoid generating links such as `/login/login`.
 */
export function portalRootUrl(value: unknown, fallback = ""): string {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  return raw.replace(/\/+$/, "").replace(/\/login$/i, "");
}

/**
 * Normalizes older links that were built by appending paths to the full
 * `/login` URL. Those links must resolve from the tenant app root instead.
 */
export function tenantAppUrl(value: unknown, fallback = ""): string {
  const root = portalRootUrl(value, fallback);
  if (!root) return "";
  return root.replace(/^(https?:\/\/[^/]+)\/login(?=\/|$)/i, "$1");
}

/** Stable, non-sensitive message reference for support traceability. */
export function messageReference(seed?: string): string {
  let hash = 2166136261;
  const value = seed || `${Date.now()}-${Math.random()}`;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0 || 1;
  let output = "";
  for (let index = 0; index < 8; index += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    output += REFERENCE_ALPHABET[state % REFERENCE_ALPHABET.length];
    if (index === 3) output += "-";
  }
  return `EML-${output}`;
}

export type EmailOrigin = { base: string; portal: string };
export type EmailPlatform = {
  name: string;
  subtitle: string;
  website: string;
  email: string;
  phone?: string;
  fromName: string;
  replyTo: string;
  editionLabel: string;
  dataResidency: string;
  privacyEmail: string;
};
export type EmailTenantContext = {
  slug: string;
  name: string;
  logoUrl?: string;
  sealUrl?: string;
  motto?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  portalUrl: string;
  workspaceType?: string;
};
export type EmailSystemMeta = {
  messageReference: string;
  generatedAt: string;
  dataResidency: string;
  tenantScoped: boolean;
};
export type EmailContext = {
  category: EmailCategory;
  spec: ReturnType<typeof categorySpec>;
  tone: ToneSpec;
  toneName: ToneName;
  origin: EmailOrigin;
  platform: EmailPlatform;
  tenant: EmailTenantContext | null;
  brand: { primary: string; ink: string; soft: string; line: string; onPrimary: string };
  system: EmailSystemMeta;
  markUrl: string;
  markUrlSmall: string;
  attachments: Array<{ name: string; detail?: string }>;
};

export type ResolveEmailContextInput = {
  category: EmailCategory;
  baseUrl?: string;
  portalUrl?: string;
  tenant?: Partial<EmailTenantContext> & { slug?: string; name?: string };
  referenceSeed?: string;
  attachments?: Array<{ name: string; detail?: string }>;
};

function absoluteAsset(pathOrUrl: string | null | undefined, origin: string): string {
  const value = String(pathOrUrl || "").trim();
  if (!value) return "";
  if (/^(https?:|data:|cid:)/i.test(value)) return value;
  if (value.startsWith("//")) return `${origin.startsWith("https:") ? "https:" : "http:"}${value}`;
  return `${origin}${value.startsWith("/") ? "" : "/"}${value}`;
}

function safeColor(value: unknown, fallback: string): string {
  const color = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

export function resolveEmailContext(input: ResolveEmailContextInput): EmailContext {
  const base = String(input.baseUrl || emailBaseUrl()).replace(/\/+$/, "");
  const spec = categorySpec(input.category);
  const toneName: ToneName = spec.tone;
  const tone = TONE[toneName];
  const slug = String(input.tenant?.slug || "").trim().toLowerCase();
  const providedPortal = portalRootUrl(
    input.portalUrl || input.tenant?.portalUrl,
    "",
  ).replace(/\/+$/, "");
  const portal =
    providedPortal ||
    (slug ? buildPortalUrl(slug, base) : base);

  const primaryColor = safeColor((input.tenant as any)?.primaryColor, spec.accent);
  const baseBrand = primaryColor ? mix(primaryColor, spec.accent, 0.22) : spec.accent;
  const brandPrimary =
    readableInkOn(baseBrand) === baseBrand ? spec.accent : baseBrand;

  const platform: EmailPlatform = {
    name: "Joan HealthCare",
    subtitle: "Healthcare operations platform",
    website: "https://joanhealth.tech",
    email: "support@joanhealth.tech",
    fromName: "Joan HealthCare",
    replyTo: "support@joanhealth.tech",
    editionLabel: "Joan Cloud",
    dataResidency: "platform-managed",
    privacyEmail: "support@joanhealth.tech",
  };

  const tenant: EmailTenantContext | null = slug || input.tenant?.name
    ? {
        slug,
        name: String(input.tenant?.name || "Joan workspace"),
        logoUrl: absoluteAsset(input.tenant?.logoUrl, base),
        sealUrl: absoluteAsset(input.tenant?.sealUrl, base),
        motto: input.tenant?.motto,
        address: input.tenant?.address,
        phone: input.tenant?.phone,
        email: input.tenant?.email,
        website: input.tenant?.website,
        portalUrl: portal,
        workspaceType: input.tenant?.workspaceType,
      }
    : null;

  return {
    category: input.category,
    spec,
    tone,
    toneName,
    origin: { base, portal },
    platform,
    tenant,
    brand: {
      primary: brandPrimary,
      ink: inkTint(primaryColor || brandPrimary),
      soft: softTint(primaryColor || brandPrimary),
      line: softLine(primaryColor || brandPrimary),
      onPrimary: readableInkOn(brandPrimary),
    },
    system: {
      messageReference: messageReference(input.referenceSeed || `${input.category}:${slug}:${base}`),
      generatedAt: new Date().toISOString(),
      dataResidency: platform.dataResidency,
      tenantScoped: Boolean(tenant),
    },
    markUrl: `${base}/email/joan-mark-192.png`,
    markUrlSmall: `${base}/email/joan-mark-96.png`,
    attachments: input.attachments || [],
  };
}

export function withAttachments(
  ctx: EmailContext,
  items: Array<{ name: string; detail?: string }>,
): EmailContext {
  return { ...ctx, attachments: items };
}
