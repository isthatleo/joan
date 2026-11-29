import { EMAIL_ICON_FILES, type EmailTone, type MedicalEmailModel } from "./model";

/**
 * Server-safe email renderer. This is intentionally a plain string builder:
 * React's `renderToStaticMarkup` cannot be imported from a Route Handler build
 * chain, and email clients need table-based markup with inline styles anyway.
 */
export function getEmailAssetBaseUrl() {
  const configured =
    process.env.EMAIL_ASSET_BASE_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL;
  if (configured?.trim()) return configured.trim().replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return process.env.NODE_ENV === "production"
    ? "https://joanhealth.tech"
    : "http://localhost:3000";
}

function esc(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Email CTAs must never become an executable scheme. Data-driven URLs (reset
 * links, portal links) are validated here at the final rendering boundary.
 */
function safeHref(value: unknown, fallback: string) {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${fallback}${raw}`;
  return fallback;
}

const TONES: Record<EmailTone, { accent: string; soft: string; text: string }> = {
  info: { accent: "#0F766E", soft: "#E8F5F2", text: "#0F5132" },
  success: { accent: "#15803D", soft: "#E9F7EF", text: "#14532D" },
  warning: { accent: "#B45309", soft: "#FEF3C7", text: "#7C2D12" },
  critical: { accent: "#B91C1C", soft: "#FEE2E2", text: "#7F1D1D" },
};

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function renderMedicalEmail(model: MedicalEmailModel) {
  const tone = TONES[model.tone] || TONES.info;
  const base = getEmailAssetBaseUrl().replace(/\/$/, "");
  const asset = (file: string) => `${base}/email/${file}`;
  const year = model.year ?? new Date().getFullYear();
  const supportEmail = model.supportEmail || "support@joan.health";
  const icon = EMAIL_ICON_FILES[model.icon] || EMAIL_ICON_FILES.message;

  const facts = (model.facts || []).slice(0, 4);
  const factRows: string[] = [];
  for (let index = 0; index < facts.length; index += 2) {
    const cells = facts
      .slice(index, index + 2)
      .map(
        (fact) => `
          <td class="joan-fact" width="50%" valign="top" style="padding:0 6px 12px;">
            <div style="padding:14px 16px;background:#F8FAFB;border:1px solid #E4EBEF;border-radius:12px;">
              <p style="margin:0 0 6px;font-size:10px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#64748B;">${esc(fact.label)}</p>
              <p style="margin:0;font-size:15px;font-weight:700;color:#0F172A;">${esc(fact.value)}</p>
            </div>
          </td>`,
      )
      .join("");
    factRows.push(`<tr>${cells}</tr>`);
  }

  const steps = (model.steps || [])
    .map(
      (step, index) => `
        <p style="margin:0;padding:10px 0;border-bottom:1px solid #EDF2F5;font-size:14px;line-height:1.6;color:#334155;">
          <span style="color:${tone.accent};font-weight:800;margin-right:8px;">${index + 1}.</span>${esc(step)}
        </p>`,
    )
    .join("");

  const sections = (model.sections || [])
    .map((section) => {
      const bullets = (section.bullets || [])
        .map(
          (bullet) =>
            `<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#475569;">• ${esc(bullet)}</p>`,
        )
        .join("");
      return `
        <div style="margin-top:18px;padding:18px;border:1px solid #E4EBEF;border-radius:14px;background:#FFFFFF;">
          <h2 style="margin:0 0 10px;font-size:16px;color:#0F172A;">${esc(section.title)}</h2>
          ${section.body ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.7;color:#475569;">${esc(section.body)}</p>` : ""}
          ${bullets}
        </div>`;
    })
    .join("");

  const cta = (label: string, url: string, primary: boolean) =>
    `<a class="joan-button" href="${esc(safeHref(url, base))}" style="display:inline-block;padding:13px 22px;border-radius:10px;${
      primary
        ? `background:${tone.accent};color:#FFFFFF;`
        : "border:1px solid #CBD5E1;color:#334155;"
    }font-size:14px;font-weight:700;text-decoration:none;">${esc(label)}</a>`;

  const ctas =
    model.primaryCta || model.secondaryCta
      ? `<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="100%"><tbody><tr><td style="padding-top:24px;">
          ${model.primaryCta ? cta(model.primaryCta.label, model.primaryCta.url, true) : ""}
          ${model.secondaryCta ? cta(model.secondaryCta.label, model.secondaryCta.url, false) : ""}
        </td></tr></tbody></table>`
      : "";

  const link = (url?: string, label?: string) =>
    url
      ? `<a href="${esc(safeHref(url, base))}" style="color:#0F766E;text-decoration:underline;">${esc(label || "")}</a>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charSet="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<title>${esc(model.heading)}</title>
<style>@media only screen and (max-width:620px){
.joan-container{width:100% !important;border-radius:12px !important;}
.joan-pad{padding-left:20px !important;padding-right:20px !important;}
.joan-hero-image{display:none !important;}
.joan-fact{display:block !important;width:100% !important;}
.joan-button{display:block !important;text-align:center !important;}
}</style>
</head>
<body style="margin:0;padding:0;background-color:#EEF3F6;font-family:${FONT};color:#0F172A;-webkit-font-smoothing:antialiased;">
<div class="joan-preheader" style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(model.eyebrow)} — ${esc(model.heading)}</div>
<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="100%"><tbody><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="640" class="joan-container" style="width:100%;max-width:640px;background:#FFFFFF;border:1px solid #DCE5EA;border-radius:18px;overflow:hidden;">
<tbody>
<tr><td class="joan-pad" style="padding:18px 32px;background:#FFFFFF;border-bottom:1px solid #E6EDF1;">
<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="100%"><tbody><tr>
<td align="left"><img src="${asset("joan-wordmark.png")}" width="164" alt="Joan Healthcare" style="display:block;width:164px;height:auto;" /></td>
<td align="right">${model.tenantName ? `<span style="display:inline-block;padding:7px 12px;border-radius:999px;background:#F1F5F9;color:#475569;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">${esc(model.tenantName)}</span>` : ""}</td>
</tr></tbody></table>
</td></tr>
<tr><td class="joan-pad" style="padding:30px 32px 32px;background:#0B4A46;">
<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="100%"><tbody><tr>
<td valign="middle">
<img src="${asset(icon)}" width="48" height="48" alt="" style="display:block;margin-bottom:16px;" />
<p style="margin:0 0 14px;color:#9FE3D6;font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;">${esc(model.eyebrow)}</p>
${model.badge ? `<span style="display:inline-block;margin-bottom:14px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,0.14);color:#FFFFFF;font-size:11px;font-weight:700;">${esc(model.badge)}</span>` : ""}
<h1 style="margin:0 0 12px;color:#FFFFFF;font-size:28px;line-height:1.22;font-weight:700;">${esc(model.heading)}</h1>
<p style="margin:0;color:rgba(255,255,255,0.86);font-size:15px;line-height:1.65;">${esc(model.intro)}</p>
</td>
<td class="joan-hero-image" align="right" valign="middle" width="220"><img src="${asset("hero-pulse.png")}" width="220" alt="" style="display:block;width:220px;height:auto;" /></td>
</tr></tbody></table>
</td></tr>
<tr><td class="joan-pad" style="padding:30px 32px 32px;">
<p style="margin:0 0 20px;font-size:16px;color:#334155;">Hello ${esc(model.recipientName)},</p>
${factRows.length ? `<table role="presentation" cellPadding="0" cellSpacing="0" border="0" width="100%" style="margin:0 0 24px;"><tbody>${factRows.join("")}</tbody></table>` : ""}
${steps ? `<h2 style="margin:26px 0 10px;font-size:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#0F766E;">What happens next</h2>${steps}` : ""}
${sections}
${ctas}
${model.note ? `<p style="margin-top:26px;padding:14px 16px;border-left:4px solid #0EA5A4;border-radius:12px;background:${tone.soft};color:${tone.text};font-size:13px;line-height:1.65;">${esc(model.note)}</p>` : ""}
</td></tr>
<tr><td class="joan-pad" style="padding:22px 32px 26px;background:#F8FAFC;border-top:1px solid #E6EDF1;">
<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#64748B;">Need help? Contact <a href="mailto:${esc(supportEmail)}" style="color:#0F766E;text-decoration:underline;">${esc(supportEmail)}</a>.</p>
<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#64748B;">This is a secure service notification. Do not share your password or one-time codes by email.</p>
<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#64748B;">
${link(model.privacyUrl, "Privacy")}${model.privacyUrl && model.termsUrl ? " · " : ""}${link(model.termsUrl, "Terms")}${model.privacyUrl || model.termsUrl ? " · " : ""}${link(model.appUrl, "Joan Health")}
</p>
<p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">© ${year} Joan Health. All rights reserved.</p>
</td></tr>
</tbody></table>
</td></tr></tbody></table>
</body></html>`;
}

export function buildMedicalEmailText(model: MedicalEmailModel) {
  const lines: string[] = [
    "JOAN HEALTHCARE",
    model.tenantName ? model.tenantName : "",
    model.eyebrow,
    "",
    model.heading,
    model.intro,
    "",
    `Hello ${model.recipientName},`,
    "",
  ];

  if (model.facts?.length) {
    lines.push("Details");
    for (const fact of model.facts) lines.push(`- ${fact.label}: ${fact.value}`);
    lines.push("");
  }

  if (model.steps?.length) {
    lines.push("What happens next");
    model.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
    lines.push("");
  }

  for (const section of model.sections || []) {
    lines.push(section.title);
    if (section.body) lines.push(section.body);
    for (const bullet of section.bullets || []) lines.push(`- ${bullet}`);
    lines.push("");
  }

  if (model.primaryCta) lines.push(`${model.primaryCta.label}: ${model.primaryCta.url}`);
  if (model.secondaryCta) lines.push(`${model.secondaryCta.label}: ${model.secondaryCta.url}`);
  if (model.primaryCta || model.secondaryCta) lines.push("");

  if (model.note) lines.push(`Note: ${model.note}`, "");

  lines.push(
    `Need help? ${model.supportEmail || "support@joan.health"}`,
    "This is a secure service notification. Never share passwords or one-time codes by email.",
    `© ${model.year ?? new Date().getFullYear()} Joan Health. All rights reserved.`,
  );

  return lines.filter((line) => line !== "").join("\n");
}
