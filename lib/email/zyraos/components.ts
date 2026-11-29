/**
 * Gateway-safe HTML building blocks for transactional email.
 *
 * CLIENT COMPATIBILITY CONTRACT
 * -----------------------------
 * Every helper here emits markup that is correct in the worst client and merely
 * enhanced in the best. Specific rules that are enforced:
 *
 *  - Layout is nested `<table role="presentation">`. Flexbox/grid do not exist
 *    in Outlook's Word engine, which is still a meaningful share of opens.
 *  - Every element carrying a visual style also carries the `em-*` classes used
 *    by `headStyles`, so dark mode can override it without inline styles
 *    (the head stylesheet uses `!important` because inline styles would win).
 *  - Images get explicit `width`/`height`, `alt`, `display:block` and `border:0`.
 *    Without those, Outlook adds a 1px border and reserves no space before the
 *    image loads, shifting the whole header.
 *  - Buttons use the canonical "bulletproof" VML pattern: a `<v:roundrect>`
 *    inside `<!--[if mso]>` with the anchor hidden from Outlook by an
 *    `<!--[if !mso]><!-->` pair. Outlook ignores `border-radius` and background
 *    on `<a>`, so without VML the CTA renders as bare underlined text.
 *  - Alpha is always `rgba()`, never 8-digit hex (see theme.ts).
 *
 * ESCAPING
 * --------
 * All interpolated text goes through `escapeHtml`/`attr`, and all interpolated
 * URLs through `safeHref`. Broadcast bodies, workspace names and recipient names are
 * user-authored; a mail client executes script, so an unescaped value here
 * would be HTML injection in every recipient's inbox.
 */

import { attr, escapeHtml, safeHref } from "./escape";
import type { EmailContext } from "./context";
import {
  CONTENT_WIDTH,
  FONT_STACK,
  headStyles,
  INK,
  MONO_STACK,
  msoComments,
  rgba,
  SPACE,
  SURFACE,
  type ToneName,
  type ToneSpec,
  TONE,
} from "./theme";

export { attr, escapeHtml, safeHref };

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** Presentation table. `width` in px; omit for a full-bleed row. */
export function row(content: string, options: {
  width?: number;
  background?: string;
  className?: string;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
} = {}): string {
  const { width = CONTENT_WIDTH, background, className, align, valign } = options;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${
    className ? ` class="${className}"` : ""
  } width="${width}"${align ? ` align="${align}"` : ""}${valign ? ` valign="${valign}"` : ""}${
    background ? ` bgcolor="${background}"` : ""
  } style="width:${width}px;max-width:${width}px;${background ? `background-color:${background};` : ""}border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;"><tr><td${align ? ` align="${align}"` : ""}${
    valign ? ` valign="${valign}"` : ""
  }>${content}</td></tr></table>`;
}

export function cell(content: string, options: {
  className?: string;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  style?: string;
  width?: number | string;
  height?: number;
  bgcolor?: string;
  colspan?: number;
} = {}): string {
  const { className, align, valign, style = "", width, height, bgcolor, colspan } = options;
  return `<td${className ? ` class="${className}"` : ""}${align ? ` align="${align}"` : ""}${
    valign ? ` valign="${valign}"` : ""
  }${width ? ` width="${width}"` : ""}${height ? ` height="${height}"` : ""}${
    colspan ? ` colspan="${colspan}"` : ""
  }${bgcolor ? ` bgcolor="${bgcolor}"` : ""} style="${style}">${content}</td>`;
}

/**
 * Horizontal spacer.
 *
 * Built from a fixed-height empty cell, not `margin-top` on the following
 * block: several clients collapse empty table cells entirely, which turns a
 * margin-based spacer into zero height.
 */
export function spacer(size: number = SPACE.lg): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td height="${size}" style="height:${size}px;line-height:${size}px;font-size:0;">&nbsp;</td></tr></table>`;
}

/**
 * Paragraph.
 *
 * Text is escaped and newlines become `<br />`. `lead` is the larger reading
 * size used for a message's opening statement.
 */
export function para(
  text: string,
  options: { lead?: boolean; muted?: boolean; align?: "left" | "center"; className?: string } = {},
): string {
  const { lead = false, muted = false, align, className = "" } = options;
  const color = muted ? INK.muted : INK.base;
  const size = lead ? 16 : 15;
  const inkClass = muted ? "em-ink-muted" : "em-ink-base";
  return `<p class="${className ? `${escapeHtml(className)} ` : ""}${inkClass}" style="margin:0 0 ${lead ? 16 : 12}px;font-family:${FONT_STACK};font-size:${size}px;line-height:1.65;color:${color};${align ? `text-align:${align};` : ""}mso-line-height-rule:exactly;">${nl2br(escapeHtml(text))}</p>`;
}

/** Escaped text rendered as a paragraph without a trailing margin. */
export function tightPara(text: string, options: { muted?: boolean } = {}): string {
  return para(text, options).replace(/margin:0 0 \d+px;/, "margin:0;");
}

export function nl2br(value: string): string {
  return String(value).replace(/\r?\n/g, "<br />");
}

export function divider(color: string = SURFACE.hairline): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" style="width:100%;border-collapse:collapse;"><tr><td height="1" bgcolor="${color}" class="em-hairline" style="height:1px;line-height:1px;font-size:0;background-color:${color};border-top:1px solid ${color};">&nbsp;</td></tr></table>`;
}

/** Uppercase letterspaced chip: category label and status pills. */
export function chip(text: string, options: { bg: string; fg: string; border?: string }): string {
  return `<span style="display:inline-block;padding:5px 10px;border-radius:4px;background-color:${options.bg};color:${options.fg};${
    options.border ? `border:1px solid ${options.border};` : ""
  }font-family:${FONT_STACK};font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;line-height:1;white-space:nowrap;mso-line-height-rule:exactly;">${escapeHtml(text)}</span>`;
}

/** Monospaced value — codes, IDs, tokens, references. */
export function mono(value: string, options: { size?: number; color?: string; weight?: number } = {}): string {
  const { size = 13, color = INK.strong, weight = 600 } = options;
  return `<span style="font-family:${MONO_STACK};font-size:${size}px;font-weight:${weight};color:${color};letter-spacing:.01em;word-break:break-all;">${escapeHtml(value)}</span>`;
}

// ---------------------------------------------------------------------------
// Document shell
// ---------------------------------------------------------------------------

export type EmailDocumentInput = {
  ctx: EmailContext;
  /** Hidden inbox-preview text. Must describe the message, not repeat the logo line. */
  preheader: string;
  title: string;
  /** Body HTML, already composed of the helpers below. */
  content: string;
  /** Set false for messages that should look identical in dark mode. */
  darkSupport?: boolean;
};

/**
 * Wraps body HTML in the full document.
 *
 * `xmlns:v`/`xmlns:o` are required for the VML button fallback to be honoured.
 * `x-apple-disable-message-reformatting` stops Apple Mail from reflowing the
 * header and detaching the CTA, a common and very visible failure on long
 * messages. The `msoComments` wrapper exists because Outlook ignores
 * `max-width` entirely: without a hard 600px table it stretches the body to
 * 100% of the window and the layout collapses.
 */
export function emailDocument(input: EmailDocumentInput): string {
  const { preheader, title, content, darkSupport = true } = input;
  return `<!doctype html>
<html lang="en" dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="${darkSupport ? "light dark" : "light"}">
<meta name="supported-color-schemes" content="${darkSupport ? "light dark" : "light"}">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<title>${escapeHtml(title)}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<![endif]-->
<style>${headStyles({ darkSupport })}</style>
</head>
<body class="em-page" style="margin:0;padding:0;width:100%;background-color:${SURFACE.page};-webkit-font-smoothing:antialiased;">
${preheaderBlock(preheader)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-page" style="width:100%;background-color:${SURFACE.page};border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
<tr><td align="center" class="em-gutter" style="padding:32px 16px;">
${msoComments(content)}
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Hidden preheader.
 *
 * Without it, clients pull the first visible line (the workspace or Joan HealthCare name)
 * into the inbox list view, so every message in the account previews as the
 * same string. The trailing `&nbsp;` padding defeats the whitespace trim some
 * clients apply when generating the preview, and `display:none` hides it in the
 * body.
 */
function preheaderBlock(text: string): string {
  return `<div class="em-preheader" style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(text)}${"&nbsp;".repeat(28)}</div>`;
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

/** 4px accent bar in the resolved brand colour. */
export function accentBar(ctx: EmailContext): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;"><tr><td height="4" bgcolor="${ctx.brand.primary}" style="height:4px;line-height:4px;font-size:0;background-color:${ctx.brand.primary};">&nbsp;</td></tr></table>`;
}

/**
 * The letterhead.
 *
 * Composition follows the branding rule documented in `context.ts`:
 *   - Tenant-scoped: workspace mark + workspace name, with the category chip
 *     identifying the message type.
 *   - Platform-only: Joan HealthCare mark + platform name.
 *
 * Structure, in one band: identity on the left (mark, name, tagline), category
 * chip on the right on the same baseline, closed by a hairline so the body below
 * starts on a clean edge.
 *
 * Three deliberate choices:
 *   - The band is tinted with `em-sunken` so it reads as a letterhead rather
 *     than as floating text, and so it re-themes in dark-mode clients.
 *   - The chip is right-aligned beside the name. Stacking it on its own row
 *     underneath left it indented against a 44px mark and visually detached
 *     from the identity it labels.
 *   - Contact details are NOT repeated here. The footer already carries
 *     email, phone, website, support and privacy; printing the same run-on
 *     line twice made the header look cluttered and the footer look copied.
 *
 * A monogram badge stands in when no logo is configured, so a workspace that has
 * never uploaded artwork still gets a professional header instead of a broken
 * image icon.
 */
export function brandHeader(ctx: EmailContext, opts: { kicker?: string } = {}): string {
  const { tenant, platform, brand, spec } = ctx;
  const mark = tenant?.logoUrl || ctx.markUrl;
  const displayName = tenant?.name || platform.name;

  // Prefer a real tagline, then something the reader can actually act on
  // (the web address), and only then a generic descriptor.
  const tagline = tenant
    ? tenant.motto || tenant.website || tenant.address || "Hospital workspace on Joan"
    : platform.subtitle || platform.website;

  const markCell = mark
    ? `<td width="52" valign="middle" style="width:52px;font-size:0;line-height:0;"><img src="${attr(mark)}" width="44" height="44" alt="${attr(displayName)}" style="display:block;width:44px;height:44px;border:1px solid ${SURFACE.hairline};border-radius:11px;outline:none;text-decoration:none;background-color:${SURFACE.card};object-fit:contain;"></td><td width="16" style="width:16px;font-size:0;line-height:0;">&nbsp;</td>`
    : `<td width="52" valign="middle" style="width:52px;font-size:0;line-height:0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="44" height="44" align="center" bgcolor="${brand.primary}" style="width:44px;height:44px;border-radius:11px;background-color:${brand.primary};color:${brand.onPrimary};font-family:${FONT_STACK};font-size:19px;font-weight:800;line-height:44px;text-align:center;vertical-align:middle;mso-line-height-rule:exactly;">${escapeHtml(spec.monogram)}</td></tr></table></td><td width="16" style="width:16px;font-size:0;line-height:0;">&nbsp;</td>`;

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-sunken em-band" bgcolor="${SURFACE.sunken}" style="background-color:${SURFACE.sunken};padding:0;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr><td class="em-gutter" style="padding:20px 28px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr>
    ${markCell}
    <td valign="middle" style="font-family:${FONT_STACK};">
      ${opts.kicker ? `<div class="em-eyebrow" style="margin-bottom:4px;font-family:${FONT_STACK};font-size:11px;line-height:1.4;letter-spacing:.12em;text-transform:uppercase;color:${INK.faint};mso-line-height-rule:exactly;">${escapeHtml(opts.kicker)}</div>` : ""}
      <div class="em-ink-strong" style="font-size:17px;font-weight:800;line-height:1.25;letter-spacing:-.015em;color:${INK.strong};mso-line-height-rule:exactly;">${escapeHtml(displayName)}</div>
      ${tagline ? `<div class="em-ink-muted" style="margin-top:3px;font-size:12px;line-height:1.45;color:${INK.muted};mso-line-height-rule:exactly;">${escapeHtml(tagline)}</div>` : ""}
    </td>
    <td width="12" style="width:12px;font-size:0;line-height:0;">&nbsp;</td>
    <td valign="middle" align="right" style="text-align:right;">
      ${chip(spec.label, {
        bg: rgba(brand.primary, 0.1),
        fg: brand.ink,
        border: rgba(brand.primary, 0.28),
      })}
    </td>
  </tr>
  </table>
  </td></tr>
  </table>
</td></tr>
<tr><td height="1" bgcolor="${SURFACE.hairline}" class="em-hairline" style="height:1px;line-height:1px;font-size:0;background-color:${SURFACE.hairline};border-top:1px solid ${SURFACE.hairline};">&nbsp;</td></tr>
</table>`;
}

/** Large title block that follows the masthead. */
export function heroBlock(
  ctx: EmailContext,
  input: { title: string; subtitle?: string; align?: "left" | "center" },
): string {
  const { title, subtitle, align = "left" } = input;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" align="${align}" style="padding:24px 28px 20px;text-align:${align};">
  <h1 class="em-ink-strong" style="margin:0 0 ${subtitle ? 8 : 0}px;font-family:${FONT_STACK};font-size:25px;font-weight:800;line-height:1.22;letter-spacing:-.025em;color:${INK.strong};mso-line-height-rule:exactly;">${escapeHtml(title)}</h1>
  ${subtitle ? `<p class="em-ink-muted" style="margin:0;font-family:${FONT_STACK};font-size:14px;line-height:1.6;color:${INK.muted};mso-line-height-rule:exactly;">${nl2br(escapeHtml(subtitle))}</p>` : ""}
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Content sections
// ---------------------------------------------------------------------------

/** A titled content section. `topBorder` draws a hairline above the heading. */
export function section(input: {
  ctx: EmailContext;
  title?: string;
  body: string;
  topBorder?: boolean;
  background?: string;
  tone?: ToneSpec;
  padded?: boolean;
}): string {
  const { ctx, title, body, topBorder = true, background, tone, padded = true } = input;
  const accent = tone?.ink ?? ctx.brand.ink;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;${background ? `background-color:${background};` : ""}">
${topBorder ? `<tr><td class="em-gutter" style="padding:${padded ? "22px 28px 0" : "0"};"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;"><tr><td height="1" bgcolor="${SURFACE.hairline}" class="em-hairline" style="height:1px;line-height:1px;font-size:0;background-color:${SURFACE.hairline};border-top:1px solid ${SURFACE.hairline};">&nbsp;</td></tr></table></td></tr>` : ""}
<tr><td class="em-gutter" style="padding:${padded ? "18px 28px 0" : "0"};">
  ${title ? `<div style="margin:0 0 12px;font-family:${FONT_STACK};font-size:11px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;line-height:1.3;color:${accent};mso-line-height-rule:exactly;">${escapeHtml(title)}</div>` : ""}
  ${body}
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Stat tiles
// ---------------------------------------------------------------------------

export type EmailStat = {
  label: string;
  value: string;
  detail?: string;
  tone?: ToneName;
  emphasis?: boolean;
};

/**
 * KPI tiles.
 *
 * Fixed-width `<td>`s carrying an `em-stat-cell` class so the mobile media
 * query can flip them to full-width blocks. The gutter lives on the cell as
 * `padding-right` rather than as margin, because Outlook collapses margin
 * between table cells and the tiles end up touching.
 */
export function statGrid(ctx: EmailContext, stats: EmailStat[]): string {
  if (!stats.length) return "";
  const columns = stats.length >= 3 ? 3 : stats.length;
  const width = Math.floor((CONTENT_WIDTH - 56) / columns);
  const gutter = 8;

  const cells = stats
    .map((stat, index) => {
      const tone = stat.tone ? TONE[stat.tone] : ctx.tone;
      const rightPad = index === stats.length - 1 ? 0 : gutter;
      return `<td class="em-stat-cell" width="${width}" valign="top" style="width:${width}px;padding-right:${rightPad}px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-sunken" bgcolor="${stat.emphasis ? tone.soft : SURFACE.sunken}" style="width:100%;border-collapse:collapse;background-color:${stat.emphasis ? tone.soft : SURFACE.sunken};border:1px solid ${stat.emphasis ? tone.line : SURFACE.hairline};border-radius:10px;">
          <tr><td style="padding:14px 15px;">
            <div class="em-ink-muted" style="margin:0 0 6px;font-family:${FONT_STACK};font-size:10px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;line-height:1.3;color:${INK.muted};mso-line-height-rule:exactly;">${escapeHtml(stat.label)}</div>
            <div class="em-ink-strong" style="margin:0;font-family:${FONT_STACK};font-size:20px;font-weight:800;line-height:1.15;letter-spacing:-.02em;color:${stat.emphasis ? tone.ink : INK.strong};mso-line-height-rule:exactly;">${escapeHtml(stat.value)}</div>
            ${stat.detail ? `<div class="em-ink-faint" style="margin:5px 0 0;font-family:${FONT_STACK};font-size:11px;line-height:1.45;color:${INK.faint};mso-line-height-rule:exactly;">${nl2br(escapeHtml(stat.detail))}</div>` : ""}
          </td></tr>
        </table>
      </td>`;
    })
    .join("");

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:4px 28px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;"><tr>${cells}</tr></table></td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Definition list
// ---------------------------------------------------------------------------

export type EmailField = { label: string; value: string; mono?: boolean; tone?: ToneName };

/**
 * Two-column label/value table.
 *
 * The value column is a `<span style="display:inline-block;width:100%">` so a long
 * value wraps inside its own column. Without it, a long value widens the table
 * past the viewport on mobile — the classic two-column-email overflow.
 */
export function definitionList(ctx: EmailContext, fields: EmailField[]): string {
  if (!fields.length) return "";
  void ctx;
  const rows = fields
    .map((field) => {
      const tone = field.tone ? TONE[field.tone] : null;
      return `<tr>
      <td class="em-ink-muted" valign="top" width="38%" style="width:38%;padding:9px 12px 9px 0;font-family:${FONT_STACK};font-size:12px;line-height:1.5;color:${INK.muted};mso-line-height-rule:exactly;border-bottom:1px solid ${SURFACE.hairline};">${escapeHtml(field.label)}</td>
      <td class="em-ink-strong" valign="top" style="padding:9px 0;font-family:${FONT_STACK};font-size:13px;line-height:1.55;color:${tone ? tone.ink : INK.strong};font-weight:600;mso-line-height-rule:exactly;border-bottom:1px solid ${SURFACE.hairline};"><span style="display:inline-block;width:100%;">${field.mono ? mono(field.value, { size: 12, color: tone ? tone.ink : INK.strong }) : nl2br(escapeHtml(field.value))}</span></td>
    </tr>`;
    })
    .join("");

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">${rows}</table>`;
}

// ---------------------------------------------------------------------------
// Data table
// ---------------------------------------------------------------------------

export type EmailColumn = {
  key: string;
  label: string;
  align?: "left" | "right" | "center";
  /** Render the cell in monospace (IDs, references). */
  mono?: boolean;
};

export type EmailTable = {
  columns: EmailColumn[];
  rows: Array<Record<string, string>>;
  /** Optional footer rows (subtotal / discount / tax / amount due). */
  footer?: Array<{ label: string; value: string; emphasis?: boolean; tone?: ToneName }>;
  /** Header band colour; defaults to the context brand. */
  tone?: ToneSpec;
  align?: "left" | "center";
};

/**
 * Data table.
 *
 * The header band is a solid brand-ink background with explicit padding rather
 * than a light background: Gmail's dark mode inverts light backgrounds but
 * leaves the text colour alone, which makes a light-on-light header unreadable.
 */
export function dataTable(ctx: EmailContext, table: EmailTable): string {
  const { columns, rows, footer, tone = ctx.tone, align = "left" } = table;
  if (!columns.length) return "";

  const head = columns
    .map((column) => {
      const textAlign = column.align ?? "left";
      return `<th align="${textAlign}" valign="bottom" style="padding:11px 12px;font-family:${FONT_STACK};font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;line-height:1.3;color:#ffffff;text-align:${textAlign};mso-line-height-rule:exactly;">${escapeHtml(column.label)}</th>`;
    })
    .join("");

  const body = rows
    .map((record, index) => {
      const striped = index % 2 === 1 ? `background-color:${SURFACE.sunken};` : "";
      return `<tr>${columns
        .map((column) => {
          const textAlign = column.align ?? "left";
          const raw = record[column.key] ?? "";
          const rendered = column.mono
            ? mono(raw, { size: 12, color: INK.base, weight: 500 })
            : nl2br(escapeHtml(raw));
          return `<td align="${textAlign}" valign="top" class="em-ink-base" style="padding:11px 12px;font-family:${FONT_STACK};font-size:13px;line-height:1.5;color:${INK.base};text-align:${textAlign};mso-line-height-rule:exactly;${striped}border-bottom:1px solid ${SURFACE.hairline};">${rendered}</td>`;
        })
        .join("")}</tr>`;
    })
    .join("");

  // Narrowed once: `footer` is optional on `EmailTable`, and the truthiness test
  // on the array alone does not narrow the reference for the `amountSummary`
  // call inside the template literal below.
  const footerRows = footer?.length ? footer : null;
  const foot = footerRows
    ? `<tfoot><tr><td colspan="${columns.length}" class="em-gutter" style="padding:0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-card" bgcolor="${SURFACE.card}" style="width:100%;border-collapse:collapse;background-color:${SURFACE.card};border:1px solid ${SURFACE.hairline};border-top:0;border-radius:0 0 9px 9px;">${amountSummary(tone, footerRows)}</table></td></tr></tfoot>`
    : "";

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;text-align:${align};">
<thead>
  <tr><td colspan="${columns.length}" bgcolor="${tone.ink}" class="em-gutter" style="padding:0;background-color:${tone.ink};">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;"><tr>${head}</tr></table>
  </td></tr>
</thead>
<tbody>
  <tr><td colspan="${columns.length}" class="em-gutter" style="padding:0;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-card" bgcolor="${SURFACE.card}" style="width:100%;border-collapse:collapse;background-color:${SURFACE.card};border:1px solid ${SURFACE.hairline};border-top:0;">${body}</table>
  </td></tr>
</tbody>
${foot}
</table>`;
}

/** Totals block: subtotal / discount / tax / amount due. */
export function amountSummary(
  tone: ToneSpec,
  rows: Array<{ label: string; value: string; emphasis?: boolean; tone?: ToneName }>,
): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
${rows
  .map((item) => {
    const itemTone = item.tone ? TONE[item.tone] : tone;
    const labelColor = item.emphasis ? itemTone.ink : INK.muted;
    const valueColor = item.emphasis ? itemTone.ink : INK.strong;
    const weight = item.emphasis ? 800 : 600;
    const size = item.emphasis ? 15 : 13;
    const fill = item.emphasis ? `background-color:${rgba(itemTone.base, 0.09)};` : "";
    return `<tr>
      <td align="left" style="padding:9px 12px;font-family:${FONT_STACK};font-size:${size}px;font-weight:${weight};line-height:1.4;color:${labelColor};mso-line-height-rule:exactly;${fill}">${escapeHtml(item.label)}</td>
      <td align="right" style="padding:9px 12px;font-family:${FONT_STACK};font-size:${size}px;font-weight:${weight};line-height:1.4;color:${valueColor};text-align:right;mso-line-height-rule:exactly;${fill}">${escapeHtml(item.value)}</td>
    </tr>`;
  })
  .join("")}</table>`;
}

/**
 * Premium eyebrow. Small, letterspaced, applied above a title. Purely additive.
 */
export function eyebrow(text: string): string {
  if (!text) return "";
  return `<div class="em-eyebrow" style="font-family:${FONT_STACK};font-size:11px;line-height:1.4;letter-spacing:.12em;text-transform:uppercase;color:${INK.faint};padding-bottom:4px;mso-line-height-rule:exactly;">${escapeHtml(text)}</div>`;
}

/**
 * Hairline brand rule. Additive visual separator.
 */
export function brandRule(ctx: EmailContext): string {
  const accent = ctx.brand.primary || ctx.tone.ink;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr><td style="height:1px;line-height:1px;padding-top:4px;padding-bottom:4px;mso-line-height-rule:exactly;"><div style="height:1px;background-color:${SURFACE.hairline};border-left:3px solid ${accent};margin:0;"></div></td></tr>
</table>`;
}

/**
 * Inset panel. Tinted border/card-like block used to highlight key details.
 */
export function insetPanel(
  ctx: EmailContext,
  content: string,
  opts: { tone?: ToneName; padded?: boolean } = {},
): string {
  const tone = TONE[opts.tone ?? ctx.toneName];
  const pad = opts.padded !== false ? "padding:14px 16px;" : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-card" bgcolor="${SURFACE.card}" style="width:100%;border-collapse:collapse;background-color:${SURFACE.card};border:1px solid ${SURFACE.hairline};border-left:3px solid ${tone.ink};border-radius:10px;">
  <tr><td class="em-gutter" style="padding:0;${pad};font-family:${FONT_STACK};font-size:13px;line-height:1.6;color:${INK.base};mso-line-height-rule:exactly;">${content}</td></tr>
</table>`;
}

/**
 * Announcement band. Premium callout strip.
 */
export function announcementBand(
  ctx: EmailContext,
  text: string,
  opts: { tone?: ToneName } = {},
): string {
  const tone = TONE[opts.tone ?? ctx.toneName];
  const bg = rgba(tone.base, 0.08);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;background-color:${bg};border-left:3px solid ${tone.ink};border-radius:10px;">
  <tr><td style="padding:10px 14px;font-family:${FONT_STACK};font-size:13px;line-height:1.6;color:${tone.ink};mso-line-height-rule:exactly;">${nl2br(escapeHtml(text))}</td></tr>
</table>`;
}

/**
 * Quote bar. Decorative accent block. Additive only.
 */
export function quoteBar(ctx: EmailContext, text: string, opts: { tone?: ToneName } = {}): string {
  const tone = TONE[opts.tone ?? ctx.toneName];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr><td width="4" valign="top" style="width:4px;"><div style="height:100%;background-color:${tone.ink};border-radius:2px;"></div></td>
  <td style="padding:0 0 0 12px;font-family:${FONT_STACK};font-size:14px;line-height:1.7;color:${INK.base};font-style:italic;mso-line-height-rule:exactly;">${nl2br(escapeHtml(text))}</td></tr>
</table>`;
}

// ---------------------------------------------------------------------------
// Callout
// ---------------------------------------------------------------------------

/**
 * Tinted advisory panel.
 *
 * Carries a 3px left border as well as a background, because some clients
 * flatten background colours on `<td>` and the border is what keeps the panel
 * visually distinct.
 */
export function callout(
  ctx: EmailContext,
  input: {
    tone?: ToneName;
    title?: string;
    text?: string;
    items?: string[];
    /** Renders the body in monospace (references, identifiers). */
    mono?: boolean;
    compact?: boolean;
  },
): string {
  const tone = input.tone ? TONE[input.tone] : ctx.tone;
  const { title, text, items, mono: useMono, compact = false } = input;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:${compact ? "0 28px" : "4px 28px"};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${tone.soft}" class="em-sunken" style="width:100%;border-collapse:collapse;background-color:${tone.soft};border:1px solid ${tone.line};border-left:3px solid ${tone.base};border-radius:9px;">
    <tr><td style="padding:${compact ? 13 : 16}px 17px;">
      ${title ? `<div style="margin:0 0 ${text || items?.length ? 7 : 0}px;font-family:${FONT_STACK};font-size:13px;font-weight:800;line-height:1.4;color:${tone.ink};mso-line-height-rule:exactly;">${escapeHtml(title)}</div>` : ""}
      ${text ? `<div style="margin:0;font-family:${useMono ? MONO_STACK : FONT_STACK};font-size:13px;line-height:1.6;color:${tone.ink};${useMono ? "word-break:break-all;" : ""}mso-line-height-rule:exactly;">${nl2br(escapeHtml(text))}</div>` : ""}
      ${items?.length ? bulletList(items, { color: tone.ink, marker: tone.base }) : ""}
    </td></tr>
  </table>
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export function bulletList(
  items: string[],
  options: { color?: string; marker?: string; muted?: boolean } = {},
): string {
  const { color = INK.base, marker = INK.faint, muted = false } = options;
  if (!items.length) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
${items
  .map(
    (item) => `<tr>
  <td valign="top" width="16" style="width:16px;padding:0 0 7px;font-family:${FONT_STACK};font-size:14px;line-height:1.6;color:${marker};mso-line-height-rule:exactly;">&#8226;</td>
  <td valign="top" class="${muted ? "em-ink-muted" : "em-ink-base"}" style="padding:0 0 7px;font-family:${FONT_STACK};font-size:14px;line-height:1.6;color:${color};mso-line-height-rule:exactly;">${nl2br(escapeHtml(item))}</td>
</tr>`,
  )
  .join("")}</table>`;
}

/** Numbered steps — onboarding, "what happens next", instructions. */
export function stepList(items: string[], options: { color?: string; badge?: string } = {}): string {
  const { color = INK.base, badge = SURFACE.sunkenDark } = options;
  if (!items.length) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
${items
  .map(
    (item, index) => `<tr>
  <td valign="top" width="26" style="width:26px;padding:2px 0 12px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="20" height="20" align="center" bgcolor="${badge}" style="width:20px;height:20px;border-radius:10px;background-color:${badge};font-family:${FONT_STACK};font-size:10px;font-weight:800;line-height:20px;text-align:center;color:#ffffff;mso-line-height-rule:exactly;">${index + 1}</td></tr></table>
  </td>
  <td valign="top" class="em-ink-base" style="padding:2px 0 12px;font-family:${FONT_STACK};font-size:14px;line-height:1.6;color:${color};mso-line-height-rule:exactly;">${nl2br(escapeHtml(item))}</td>
</tr>`,
  )
  .join("")}</table>`;
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export type EmailButton = {
  label: string;
  href: string;
  variant?: "primary" | "secondary" | "ghost";
};

/**
 * Bulletproof CTA button.
 *
 * Outlook (Word engine) ignores `border-radius` and `background-color` on `<a>`,
 * so a purely-CSS button renders as unstyled underlined text in the largest
 * corporate mail client family. The standard fix is a VML `v:roundrect` inside
 * an `<!--[if mso]>` conditional, with the normal anchor hidden from Outlook by
 * an `<!--[if !mso]><!-->` pair.
 *
 * `arcsize` is a percentage of half the shorter side, so it is chosen to match
 * the 9px radius at this button height rather than hardcoded from a template.
 */
export function button(
  ctx: EmailContext,
  input: EmailButton,
  options: { full?: boolean } = {},
): string {
  const { label, href } = input;
  const variant = input.variant ?? "primary";
  const primary = variant === "primary";
  const ghost = variant === "ghost";

  const hrefValue = safeHref(href, { origin: ctx.origin.portal });
  const bg = primary ? ctx.brand.primary : ghost ? "transparent" : SURFACE.sunken;
  const fg = primary ? ctx.brand.onPrimary : ghost ? ctx.brand.ink : INK.strong;
  const vmlFg = primary ? ctx.brand.onPrimary : INK.strong;
  const border = primary || ghost ? "" : `border:1px solid ${SURFACE.hairlineStrong};`;
  const vmlStroke = primary || ghost ? "f" : "t";
  const size = primary ? 15 : 14;
  const padH = primary ? 30 : 22;
  const width = Math.max(180, Math.min(320, 22 + label.length * 8 + padH));

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${
    options.full ? ' width="100%"' : ""
  } style="border-collapse:collapse;${options.full ? "width:100%;" : ""}"><tr>
<td align="center"${options.full ? ' width="100%"' : ""} bgcolor="${bg}" style="border-radius:9px;background-color:${bg};mso-padding-alt:0 ${padH}px 0;">
  <!--[if mso]>
  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${attr(hrefValue)}" style="height:46px;v-text-anchor:middle;width:${width}px;" arcsize="20%" stroke="${vmlStroke}" fillcolor="${bg}">
    <w:anchorlock/>
    <center style="color:${vmlFg};font-family:Arial,sans-serif;font-size:${size}px;font-weight:bold;">${escapeHtml(label)}</center>
  </v:roundrect>
  <![endif]-->
  <!--[if !mso]><!-- -->
  <a class="em-btn${primary ? "" : " em-btn-secondary"}" href="${attr(hrefValue)}" target="_blank" style="display:inline-block;padding:14px ${padH}px;font-family:${FONT_STACK};font-size:${size}px;font-weight:700;line-height:1.2;color:${fg};text-decoration:none;border-radius:9px;${border}mso-line-height-rule:exactly;">${escapeHtml(label)}</a>
  <!--<![endif]-->
</td></tr></table>`;
}

/** Primary CTA plus optional secondary actions, stacked on mobile. */
export function buttonRow(ctx: EmailContext, buttons: EmailButton[]): string {
  if (!buttons.length) return "";
  const primary = buttons.filter((item) => (item.variant ?? "primary") === "primary");
  const others = buttons.filter((item) => (item.variant ?? "primary") !== "primary");

  const primaryBlock = primary.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;"><tr><td class="em-gutter" align="center" style="padding:0 28px;">${button(ctx, primary[0], { full: true })}</td></tr></table>`
    : "";

  const secondaryBlock = others.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;"><tr><td class="em-gutter" align="center" style="padding:0 28px;">${others
        .map((item) => button(ctx, item))
        .join('<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td height="10" style="height:10px;font-size:0;line-height:0;">&nbsp;</td></tr></table>')}</td></tr></table>`
    : "";

  return `${primaryBlock}${secondaryBlock}`;
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export type EmailTimelineEntry = { label: string; value: string; detail?: string; done?: boolean };

export function timeline(ctx: EmailContext, entries: EmailTimelineEntry[]): string {
  if (!entries.length) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
${entries
  .map((entry, index) => {
    const isLast = index === entries.length - 1;
    const dotColor = entry.done === false ? SURFACE.hairlineStrong : ctx.brand.primary;
    return `<tr>
  <td valign="top" width="18" style="width:18px;padding:0;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" width="10" height="10" style="width:10px;height:10px;font-size:0;line-height:0;">${circle(dotColor)}</td>
      ${isLast ? "" : `<td width="2" bgcolor="${SURFACE.hairline}" style="width:2px;background-color:${SURFACE.hairline};font-size:0;line-height:0;">&nbsp;</td>`}
    </tr></table>
  </td>
  <td valign="top" style="padding:0 0 ${isLast ? 0 : 16}px 8px;">
    <div class="em-ink-strong" style="margin:0;font-family:${FONT_STACK};font-size:13px;font-weight:700;line-height:1.45;color:${INK.strong};mso-line-height-rule:exactly;">${escapeHtml(entry.value)}</div>
    <div class="em-ink-faint" style="margin:2px 0 0;font-family:${FONT_STACK};font-size:11px;line-height:1.45;color:${INK.faint};mso-line-height-rule:exactly;">${escapeHtml(entry.label)}${entry.detail ? ` · ${escapeHtml(entry.detail)}` : ""}</div>
  </td>
</tr>`;
  })
  .join("")}</table>`;
}

/** 10px filled dot. A table cell, not a border-radius div, so Outlook renders it. */
function circle(color: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="10" height="10" bgcolor="${color}" style="width:10px;height:10px;background-color:${color};border-radius:5px;font-size:0;line-height:0;">&nbsp;</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Attachment notice
// ---------------------------------------------------------------------------

/**
 * Names the attached files.
 *
 * A reader on mobile web, or behind a gateway that strips attachments, still
 * needs to know a contract PDF is expected. Listing it also matches the
 * "attached to this message" pattern people already understand from banking mail.
 */
export function attachmentNotice(ctx: EmailContext): string {
  if (!ctx.attachments.length) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:0 28px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${SURFACE.sunken}" class="em-sunken" style="width:100%;border-collapse:collapse;background-color:${SURFACE.sunken};border:1px dashed ${SURFACE.hairlineStrong};border-radius:9px;">
    <tr><td style="padding:14px 16px;">
      <div class="em-ink-muted" style="margin:0 0 8px;font-family:${FONT_STACK};font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;line-height:1.3;color:${INK.muted};mso-line-height-rule:exactly;">Attached to this message</div>
      ${ctx.attachments
        .map(
          (file) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;"><tr>
      <td valign="top" class="em-ink-strong" style="padding:2px 0;font-family:${MONO_STACK};font-size:12px;font-weight:600;line-height:1.5;color:${INK.strong};word-break:break-all;">${escapeHtml(file.name)}</td>
      <td valign="top" align="right" class="em-ink-faint" style="padding:2px 0 2px 12px;font-family:${FONT_STACK};font-size:11px;line-height:1.5;color:${INK.faint};white-space:nowrap;">${escapeHtml(file.detail ?? "PDF")}</td>
    </tr></table>`,
        )
        .join("")}
    </td></tr>
  </table>
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// System metadata + footer
// ---------------------------------------------------------------------------

/**
 * The system metadata panel.
 *
 * This is the visible half of the "include the system metadata" requirement:
 * what system sent this, for which workspace, which reference to quote to support,
 * when it was generated, and where the data is held. Rendered as content
 * rather than headers because a recipient must be able to read it.
 */
export function systemMetadata(
  ctx: EmailContext,
  extra: Array<{ label: string; value: string; mono?: boolean }> = [],
): string {
  const { platform, tenant, system } = ctx;
  const rows: EmailField[] = [
    { label: "Delivered by", value: `${platform.editionLabel} (${platform.fromName})` },
    { label: "Message reference", value: system.messageReference, mono: true },
    { label: "Generated", value: formatTimestamp(system.generatedAt) },
  ];

  if (tenant) {
    rows.push({ label: "Workspace", value: tenant.name });
    // The tenant portal root already carries the slug, so only the canonical
    // Joan sign-in surface is appended. Never append the slug a second time.
    rows.push({ label: "Sign-in address", value: `${tenant.portalUrl}/login`, mono: true });
    if (tenant.workspaceType) rows.push({ label: "Workspace type", value: titleCase(tenant.workspaceType) });
  }

  rows.push({ label: "Data residency", value: titleCase(system.dataResidency) });

  for (const item of extra) {
    rows.push({ label: item.label, value: item.value, mono: item.mono });
  }

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:0 28px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-sunken" bgcolor="${SURFACE.sunken}" style="width:100%;border-collapse:collapse;background-color:${SURFACE.sunken};border:1px solid ${SURFACE.hairline};border-radius:10px;">
    <tr><td style="padding:16px 18px 6px;font-family:${FONT_STACK};font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;line-height:1.3;color:${INK.muted};mso-line-height-rule:exactly;">System information</td></tr>
    <tr><td style="padding:0 18px 16px;">${definitionList(ctx, rows)}</td></tr>
  </table>
</td></tr></table>`;
}

/**
 * Footer.
 *
 * Carries the sender's own identity (workspace when tenant-scoped, otherwise
 * Joan HealthCare), the platform system line, support and privacy contacts, why the
 * recipient is receiving this, and — for bulk mail only — an unsubscribe link.
 *
 * `unsubscribeUrl` must be omitted for genuinely transactional mail. Offering
 * unsubscribe on a one-off password reset actively trains recipients to ignore
 * the link, which is the fastest way to damage the sending domain's reputation.
 *
 * `reason` has no default: "why you received this" is a compliance
 * expectation, not decoration, so it must be supplied explicitly at every call
 * site rather than silently defaulting to something vague.
 */
export function emailFooter(
  ctx: EmailContext,
  options: { reason: string; unsubscribeUrl?: string | null; note?: string },
): string {
  const { platform, tenant, system } = ctx;
  const identity = tenant ? tenant.name : platform.name;
  const identityContact = [
    tenant?.email || platform.email,
    tenant?.phone || platform.phone,
    tenant?.website || platform.website,
  ]
    .filter(Boolean)
    .filter((value, index, all) => all.indexOf(value) === index);

  const year = new Date(system.generatedAt).getUTCFullYear();
  const unsubscribe = options.unsubscribeUrl
    ? safeHref(options.unsubscribeUrl, { origin: ctx.origin.base })
    : "";

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${CONTENT_WIDTH}" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:24px 28px 0;">${divider()}</td></tr>
<tr><td class="em-gutter" style="padding:18px 28px 0;">
  ${options.note ? `<p class="em-ink-muted" style="margin:0 0 14px;font-family:${FONT_STACK};font-size:12px;line-height:1.6;color:${INK.muted};mso-line-height-rule:exactly;">${nl2br(escapeHtml(options.note))}</p>` : ""}
  <p class="em-ink-base" style="margin:0 0 4px;font-family:${FONT_STACK};font-size:12px;font-weight:700;line-height:1.5;color:${INK.base};mso-line-height-rule:exactly;">${escapeHtml(identity)}</p>
  ${identityContact.length ? `<p class="em-ink-faint" style="margin:0 0 14px;font-family:${FONT_STACK};font-size:11px;line-height:1.55;color:${INK.faint};mso-line-height-rule:exactly;">${identityContact.map(escapeHtml).join("  ·  ")}</p>` : ""}
  <p class="em-ink-faint" style="margin:0 0 4px;font-family:${FONT_STACK};font-size:11px;line-height:1.55;color:${INK.faint};mso-line-height-rule:exactly;">Sent by ${escapeHtml(platform.editionLabel)}${tenant ? ` on behalf of ${escapeHtml(tenant.name)}` : ""}.</p>
  <p class="em-ink-faint" style="margin:0 0 12px;font-family:${FONT_STACK};font-size:11px;line-height:1.55;color:${INK.faint};mso-line-height-rule:exactly;">Reference <span style="font-family:${MONO_STACK};">${escapeHtml(system.messageReference)}</span>${tenant ? ` · ${escapeHtml(tenant.slug)}` : ""} · Data held in ${escapeHtml(titleCase(system.dataResidency))}.</p>
  <p class="em-ink-faint" style="margin:0 0 12px;font-family:${FONT_STACK};font-size:11px;line-height:1.55;color:${INK.faint};mso-line-height-rule:exactly;">Why you received this: ${escapeHtml(options.reason)}</p>
  <p class="em-ink-faint" style="margin:0;font-family:${FONT_STACK};font-size:11px;line-height:1.55;color:${INK.faint};mso-line-height-rule:exactly;">Support <a href="mailto:${attr(platform.replyTo)}" style="color:${INK.muted};text-decoration:underline;">${escapeHtml(platform.replyTo)}</a>${platform.phone ? ` &middot; ${escapeHtml(platform.phone)}` : ""} &middot; Privacy <a href="mailto:${attr(platform.privacyEmail)}" style="color:${INK.muted};text-decoration:underline;">${escapeHtml(platform.privacyEmail)}</a>${unsubscribe ? ` &middot; <a href="${attr(unsubscribe)}" style="color:${INK.muted};text-decoration:underline;">Unsubscribe</a>` : ""}</p>
</td></tr>
<tr><td class="em-gutter" align="center" style="padding:20px 28px 0;">
  <img src="${attr(ctx.markUrlSmall)}" width="20" height="20" alt="" style="display:block;width:20px;height:20px;margin:0 auto;border:0;border-radius:5px;outline:none;opacity:.55;">
  <p class="em-ink-faint" style="margin:8px 0 0;font-family:${FONT_STACK};font-size:10px;line-height:1.5;color:${INK.faint};mso-line-height-rule:exactly;">&copy; ${year} ${escapeHtml(platform.name)}. All rights reserved.</p>
</td></tr>
</table>`;
}

/** Closing sign-off. Renders nothing when no name is supplied. */
export function signOff(ctx: EmailContext, input: { name?: string; title?: string; org?: string } = {}): string {
  const { name, title, org } = input;
  if (!name) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="em-container" style="width:100%;max-width:${CONTENT_WIDTH}px;border-collapse:collapse;">
<tr><td class="em-gutter" style="padding:20px 28px 0;">
  <p class="em-ink-base" style="margin:0;font-family:${FONT_STACK};font-size:14px;line-height:1.65;color:${INK.base};mso-line-height-rule:exactly;">Kind regards,<br><strong>${escapeHtml(name)}</strong>${title ? `<br><span class="em-ink-muted" style="color:${INK.muted};">${escapeHtml(title)}</span>` : ""}${org ? `<br><span class="em-ink-faint" style="color:${INK.faint};font-size:12px;">${escapeHtml(org)}</span>` : ""}</p>
</td></tr></table>`;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * `en-GB` date + `h23` hour cycle.
 *
 * `hour12: false` alone resolves to `h24` in some ICU builds, which renders
 * midnight as "24:00" — a visibly wrong timestamp in a transactional message
 * that people use to reconcile records. `hourCycle: "h23"` pins it to 00-23.
 */
export function formatTimestamp(iso: string, withZone = true): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hourCycle: "h23",
  }).format(date);
  return withZone ? `${formatted} UTC` : formatted;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Money formatting for a tenant's currency.
 *
 * Falls back to the raw amount when the currency code is not something
 * `Intl` recognises: a receipt showing "Invalid currency" is worse than one
 * showing the number unformatted.
 */
export function formatMoney(amount: number, currencyCode = "USD", locale = "en-US"): string {
  if (!Number.isFinite(amount)) return "—";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currencyCode}`;
  }
}

export function titleCase(value: string): string {
  return String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

/** Human list: "a", "a and b", "a, b and c". */
export function humanList(items: Array<string | null | undefined>): string {
  const list = items.filter((item): item is string => Boolean(item));
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}
