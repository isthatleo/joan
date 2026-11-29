/**
 * Email design tokens and colour utilities.
 *
 * Everything in this module exists to satisfy hard constraints imposed by real
 * mail clients. The rules that shaped it:
 *
 *  1. NO 8-DIGIT HEX. `#rrggbbaa` is unsupported by Outlook/Word and by older
 *     WebKit. Alpha is always expressed as `rgba()`.
 *  2. INLINE STYLES ARE LOAD-BEARING. Gmail strips `<style>` from the head in
 *     many contexts (and Outlook ignores it entirely), so every visual
 *     property must be inline. The head `<style>` we do emit is only for
 *     progressive enhancement: dark mode and responsive media queries.
 *  3. TABLE LAYOUT. Flex/grid are unavailable in Outlook. Layout is nested
 *     tables with `role="presentation"`.
 *  4. `mso-line-height-rule:exactly` is required or Outlook adds ~20% extra
 *     leading to every line.
 *  5. Dark mode is opt-in per element via `color-scheme` + `[data-ogsc]`
 *     overrides, otherwise Gmail/Apple invert our carefully chosen palette.
 *
 * PREMIUM STATIONERY (this restructure)
 * --------------------------------------
 * The palette below is tuned for a "premium stationery" look:
 *
 *   - A deep slate-navy DARK MASTHEAD band (`INK.band`) carrying the mark,
 *     name and category chip, sealed top and bottom by the brand accent.
 *     A dark header reads as higher-end stationery and keeps the Ronxanne
 *     amber accent screen-visible on every client without depending on images.
 *   - A single WHITE CARD shell (see `emailDocument` in components.ts) with
 *     soft hairline and layered shadow, so the message reads as one coherent
 *     document rather than loose bands floating on the page background.
 *   - Softer, cooler page background and hairlines (`SURFACE.page`) so the
 *     white card visibly lifts off the canvas in modern clients.
 *   - Consistent radii (`RADIUS`) and shadow ramp (`SHADOW`) shared by every
 *     component instead of per-component copy-paste of magic numbers.
 */

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

export const INK = {
  /** Headline / strongest text. */
  strong: "#0f172a",
  /** Body copy. */
  base: "#334155",
  /** Secondary copy, captions, table headers. */
  muted: "#5b6b84",
  /** Tertiary — footers, disclaimers. */
  faint: "#94a3b8",
  /** Deep slate-navy masthead band behind the letterhead. */
  band: "#0b1220",
  /** Primary text on the masthead band. */
  onBand: "#eef2f8",
  /** Secondary text on the masthead band. */
  onBandMuted: "#c3cfdf",
  /** Tertiary text on the masthead band. */
  onBandFaint: "#8a99b3",
  /** On-dark variants (general use). */
  onDark: "#ffffff",
  onDarkMuted: "#cbd5e1",
  onDarkFaint: "#94a3b8",
} as const;

export const SURFACE = {
  /** Message background, behind the card. */
  page: "#eef2f7",
  /** Card background — the single white document shell. */
  card: "#ffffff",
  /** Recessed block inside the layout (tables, data grids). */
  sunken: "#f7f9fc",
  /** Recessed block on a dark header. */
  sunkenDark: "#1e293b",
  hairline: "#e4e9f1",
  hairlineStrong: "#cbd5e1",
} as const;

/**
 * Semantic tones. Each maps to a category accent and is used for callouts,
 * status chips and data emphasis. Deliberately high-contrast on white.
 */
export const TONE = {
  brand: { base: "#f97316", ink: "#9a3412", soft: "#fff6ed", line: "#fdba74" },
  info: { base: "#2563eb", ink: "#1e3a8a", soft: "#eef4ff", line: "#bfdbfe" },
  success: { base: "#059669", ink: "#065f46", soft: "#ecfdf5", line: "#a7f3d0" },
  warning: { base: "#b45309", ink: "#78350f", soft: "#fffbeb", line: "#fde68a" },
  danger: { base: "#dc2626", ink: "#7f1d1d", soft: "#fef2f2", line: "#fecaca" },
  neutral: { base: "#475569", ink: "#1e293b", soft: "#f8fafc", line: "#e2e8f0" },
} as const;

export type ToneName = keyof typeof TONE;
export type ToneSpec = (typeof TONE)[ToneName];

// ---------------------------------------------------------------------------
// Shape + elevation tokens
// ---------------------------------------------------------------------------

/** Shared corner radii. Modest and coherent across the card. */
export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
} as const;

/** Elevation ramp. `card` is the document shell; `lift` is for inset panels. */
export const SHADOW = {
  card: "0 1px 2px 0 rgba(15,23,42,0.06), 0 20px 44px -18px rgba(15,23,42,0.18)",
  lift: "0 1px 2px 0 rgba(15,23,42,0.05), 0 6px 16px -8px rgba(15,23,42,0.12)",
} as const;

// ---------------------------------------------------------------------------
// Typography + metrics
// ---------------------------------------------------------------------------

/**
 * System stack. Outlook resolves the tail to Arial/Liberation Sans; the leading
 * `-apple-system` / `Segoe UI` entries give modern clients something better
 * than Arial without a web font round-trip.
 */
export const FONT_STACK =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/** Monospace stack for codes, tokens, IDs, references. */
export const MONO_STACK = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

/**
 * 600px content column. Deliberately narrower than the 640-700px used by
 * marketing blasts: these are transactional messages, and a tighter measure
 * keeps line length readable on mobile where the column is the viewport.
 */
export const CONTENT_WIDTH = 600;

export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

// ---------------------------------------------------------------------------
// Colour maths
// ---------------------------------------------------------------------------

export type Rgb = { r: number; g: number; b: number };

/** Parses `#rgb` / `#rrggbb` (case-insensitive) into 8-bit channels. */
export function parseHex(hex: string): Rgb | null {
  if (typeof hex !== "string") return null;
  const value = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]+$/.test(value)) return null;
  if (value.length === 3) {
    return {
      r: parseInt(value[0] + value[0], 16),
      g: parseInt(value[1] + value[1], 16),
      b: parseInt(value[2] + value[2], 16),
    };
  }
  if (value.length === 6) {
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16),
    };
  }
  return null;
}

function clampChannel(value: number) {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHexPair(value: number) {
  return clampChannel(value).toString(16).padStart(2, "0");
}

/**
 * `rgba()` string for a colour at a given alpha.
 *
 * Falls back to a caller-supplied colour when the input is not parseable, so a
 * malformed tenant brand colour degrades to "no transparency" rather than
 * emitting invalid CSS that would make the whole declaration (and the element's
 * remaining background) drop.
 */
export function rgba(color: string, alpha: number, fallback = SURFACE.card): string {
  const rgb = parseHex(color);
  if (!rgb) return alpha >= 1 ? fallback : fallback;
  const a = Math.max(0, Math.min(1, Number(alpha)));
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${Number(a.toFixed(3))})`;
}

/** Relative luminance per WCAG 2.1, sRGB-linearised. */
export function relativeLuminance(color: string): number {
  const rgb = parseHex(color);
  if (!rgb) return 1;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG contrast ratio between two colours, 1–21. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Picks black or white text for a background.
 *
 * A workspace can configure any hex as its brand colour, including mid-tones where
 * white text is illegible. Switching to dark ink on light brand colours is what
 * keeps the masthead readable instead of producing washed-out text.
 */
export function readableInkOn(background: string, dark = INK.strong, light = "#ffffff"): string {
  return contrastRatio("#ffffff", background) >= contrastRatio(dark, background) ? light : dark;
}

/** Lightens (positive) or darkens (negative) a colour by a 0–1 amount. */
export function shift(color: string, amount: number): string {
  const rgb = parseHex(color);
  if (!rgb) return color;
  if (amount >= 0) {
    return `#${toHexPair(rgb.r + (255 - rgb.r) * amount)}${toHexPair(rgb.g + (255 - rgb.g) * amount)}${toHexPair(rgb.b + (255 - rgb.b) * amount)}`;
  }
  const d = Math.abs(amount);
  return `#${toHexPair(rgb.r * (1 - d))}${toHexPair(rgb.g * (1 - d))}${toHexPair(rgb.b * (1 - d))}`;
}

/** Linear blend of two colours. `weight` is how much of `b` to apply (0–1). */
export function mix(a: string, b: string, weight: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca) return b;
  if (!cb) return a;
  const w = Math.max(0, Math.min(1, weight));
  return `#${toHexPair(ca.r + (cb.r - ca.r) * w)}${toHexPair(ca.g + (cb.g - ca.g) * w)}${toHexPair(ca.b + (cb.b - ca.b) * w)}`;
}

/**
 * Derives a readable "soft" background for a brand colour — a very light tint
 * that keeps hue identity but is safe to put dark text on.
 */
export function softTint(color: string): string {
  return mix(color, "#ffffff", 0.92);
}

/** Derives a hairline that reads as a tint of the brand colour. */
export function softLine(color: string): string {
  return mix(color, "#ffffff", 0.68);
}

/** Darkens a brand colour for text use, guaranteeing legibility on white. */
export function inkTint(color: string): string {
  const rgb = parseHex(color);
  if (!rgb) return TONE.brand.ink;
  // Walk toward black until the colour clears 4.5:1 against white.
  let out = color;
  for (let step = 0; step < 10; step += 1) {
    if (contrastRatio(out, "#ffffff") >= 4.5) return out;
    out = shift(out, -0.12);
  }
  return TONE.brand.ink;
}

// ---------------------------------------------------------------------------
// Categories — one per email type, so every message is visually distinct
// ---------------------------------------------------------------------------

/**
 * Every distinct email type the platform can send.
 *
 * The per-category `accent` is what makes a `signature_declined` (red) instantly
 * distinguishable from a `signature_request` (brand orange) in a crowded inbox,
 * and `label` renders as the letterspaced chip in the masthead so the type is
 * legible even when images are blocked.
 */
export type EmailCategory =
  | "provisioning"
  | "provisioning_copy"
  | "access_granted"
  | "access_reset"
  | "subscription_invoice"
  | "nightly_digest"
  | "broadcast_admin"
  | "broadcast_owner"
  | "health_guardian"
  | "signature_request"
  | "signature_reminder"
  | "contract_executed"
  | "signature_declined"
  | "contract_update"
  | "receipt"
  | "purge_notice"

export type EmailCategorySpec = {
  /** Letterspaced chip text in the header. */
  readonly label: string;
  /** Semantic tone driving the accent bar, chip and callouts. */
  readonly tone: ToneName;
  /** Single-character monogram rendered in the header badge. */
  readonly monogram: string;
  /** Falls back to the category accent when the tenant has no brand colour. */
  readonly accent: string;
};

export const EMAIL_CATEGORIES: Record<EmailCategory, EmailCategorySpec> = {
  provisioning: { label: "Workspace Provisioned", tone: "success", monogram: "P", accent: "#059669" },
  provisioning_copy: { label: "Provisioning Copy", tone: "neutral", monogram: "P", accent: "#475569" },
  access_granted: { label: "Access Granted", tone: "brand", monogram: "A", accent: "#f97316" },
  access_reset: { label: "Access Reset", tone: "warning", monogram: "R", accent: "#b45309" },
  subscription_invoice: { label: "Subscription Invoice", tone: "brand", monogram: "$", accent: "#f97316" },
  nightly_digest: { label: "Nightly Digest", tone: "info", monogram: "N", accent: "#2563eb" },
  broadcast_admin: { label: "Workspace Broadcast", tone: "brand", monogram: "B", accent: "#f97316" },
  broadcast_owner: { label: "Owner Broadcast", tone: "brand", monogram: "B", accent: "#f97316" },
  health_guardian: { label: "Health Notice", tone: "danger", monogram: "H", accent: "#dc2626" },
  signature_request: { label: "Signature Request", tone: "brand", monogram: "S", accent: "#f97316" },
  signature_reminder: { label: "Signature Reminder", tone: "warning", monogram: "S", accent: "#b45309" },
  contract_executed: { label: "Contract Executed", tone: "success", monogram: "E", accent: "#059669" },
  signature_declined: { label: "Signature Declined", tone: "danger", monogram: "D", accent: "#dc2626" },
  // Neutral on purpose: the signatory/panel/amendment family covers one benign
  // change and three disruptive ones, and a single accent cannot be right for
  // all four. The body carries the severity instead.
  contract_update: { label: "Contract Update", tone: "neutral", monogram: "U", accent: "#475569" },
  receipt: { label: "Payment Receipt", tone: "success", monogram: "R", accent: "#059669" },
  // One message shape, four severities: the accent is set in the template per stage.
  purge_notice: { label: "Tenant Purge Notice", tone: "neutral", monogram: "!", accent: "#475569" },
};

export function categorySpec(category: EmailCategory): EmailCategorySpec {
  return EMAIL_CATEGORIES[category] ?? EMAIL_CATEGORIES.access_granted;
}

// ---------------------------------------------------------------------------
// Outlook / dark-mode head stylesheet
// ---------------------------------------------------------------------------

/**
 * Head stylesheet. Every rule here is progressive enhancement — if a client
 * discards it, the inline styles still produce a correct, readable message.
 *
 * - `color-scheme` opts the message into native dark-mode handling so the OS
 *   does not re-invert our own palette on top of it.
 * - The `[data-ogsc]` / `[data-ogsb]` selectors are Gmail's app-specific hooks
 *   for iOS and Android dark mode.
 */
export function headStyles(options: { darkSupport?: boolean } = {}) {
  const dark = options.darkSupport === false ? "" : `
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {
      .em-page { background-color: #0b1120 !important; }
      .em-card { background-color: #0f172a !important; border-color: #273149 !important; box-shadow: none !important; }
      .em-sunken { background-color: #1e293b !important; }
      .em-band { background-color: #0e1729 !important; }
      .em-band, .em-band .em-band-chip { background-color: #0e1729 !important; }
      .em-ink-strong, .em-ink-base { color: #f8fafc !important; }
      .em-ink-muted { color: #cbd5e1 !important; }
      .em-ink-faint { color: #94a3b8 !important; }
      .em-eyebrow { color: #fdba74 !important; }
      .em-call-title { color: #eef2f8 !important; }
      .em-call-body { color: #cbd5e1 !important; }
      .em-cred-label { color: #cbd5e1 !important; }
      .em-cred-value { color: #f8fafc !important; }
      .em-hairline { border-color: #334155 !important; }
      .em-btn-secondary { background-color: #1e293b !important; border-color: #334155 !important; }
    }
    [data-ogsc] .em-page { background-color: #0b1120 !important; }
    [data-ogsc] .em-card { background-color: #0f172a !important; border-color: #273149 !important; box-shadow: none !important; }
    [data-ogsc] .em-sunken { background-color: #1e293b !important; }
    [data-ogsc] .em-band, [data-ogsc] .em-band .em-band-chip { background-color: #0e1729 !important; }
    [data-ogsc] .em-ink-strong, [data-ogsc] .em-ink-base { color: #f8fafc !important; }
    [data-ogsc] .em-ink-muted { color: #cbd5e1 !important; }
    [data-ogsc] .em-ink-faint { color: #94a3b8 !important; }
    [data-ogsc] .em-eyebrow { color: #fdba74 !important; }
    [data-ogsc] .em-call-title { color: #eef2f8 !important; }
    [data-ogsc] .em-call-body { color: #cbd5e1 !important; }
    [data-ogsc] .em-hairline { border-color: #334155 !important; }
  `;
  return `
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    table { border-collapse: collapse !important; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; }
    a { color: inherit; }
    /* Clients that strip the preheader leave a blank line otherwise. */
    .em-preheader { display: none !important; visibility: hidden !important; opacity: 0 !important; color: transparent !important; height: 0 !important; width: 0 !important; overflow: hidden !important; mso-hide: all !important; }
    @media only screen and (max-width: 620px) {
      .em-container { width: 100% !important; }
      .em-gutter { padding-left: 20px !important; padding-right: 20px !important; }
      .em-stack { display: block !important; width: 100% !important; max-width: 100% !important; }
      .em-stat { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
      .em-stat-cell { padding-bottom: 12px !important; }
      .em-btn { display: block !important; width: 100% !important; }
      .em-hide-mobile { display: none !important; }
    }
    @media print {
      .em-page { background: #ffffff !important; }
      .em-card { box-shadow: none !important; border: 1px solid #cbd5e1 !important; }
    }
    ${dark}
  `;
}

/**
 * Outlook conditional scaffolding.
 *
 * Outlook (Word engine) ignores `border-radius`, `max-width` and CSS background
 * on many elements, and it renders 1px cell padding as a 1px gap. `mso` classes
 * plus conditional comments patch the specific things that break.
 */
export function msoComments(body: string): string {
  return `<!--[if mso]><table role="presentation" width="${CONTENT_WIDTH}" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
${body}
<!--[if mso]></td></tr></table><![endif]-->`;
}