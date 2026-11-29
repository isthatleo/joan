/**
 * Generates deterministic PNG assets used by transactional emails.
 * PNG (not SVG) is used because major mailbox clients do not render SVG reliably.
 *
 * Run: node scripts/generate-email-assets.mjs
 */
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "public", "email");
await mkdir(outDir, { recursive: true });

const icon = (body, background = "#E8F5F2", stroke = "#0F766E") => `
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="24" fill="${background}"/>
  <g fill="none" stroke="${stroke}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>`;

const assets = [
  {
    file: "joan-wordmark.png",
    svg: await readFile(path.join(root, "public", "assets", "icons", "logo-full.svg"), "utf8"),
    width: 328,
  },
  {
    file: "hero-pulse.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220">
      <defs>
        <linearGradient id="fade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity=".04"/>
        </linearGradient>
      </defs>
      <circle cx="520" cy="34" r="118" fill="url(#fade)"/>
      <circle cx="600" cy="170" r="92" fill="url(#fade)"/>
      <path d="M20 138 H120 L145 138 L160 96 L184 182 L210 118 L228 138 H330 L350 138 L366 108 L388 172 L410 132 L430 138 H620"
        fill="none" stroke="#ffffff" stroke-opacity=".72" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M28 172 H180 M470 48 H610" fill="none" stroke="#ffffff" stroke-opacity=".2" stroke-width="2"/>
    </svg>`,
    width: 640,
  },
  { file: "icon-provisioning.png", svg: icon(`<path d="M48 20v28M34 34h28"/><path d="M24 58h48v16a8 8 0 0 1-8 8H32a8 8 0 0 1-8-8V58Z"/><path d="M36 70h8"/>`) },
  { file: "icon-invoice.png", svg: icon(`<path d="M28 18h32a4 4 0 0 1 4 4v58l-10-6-10 6-10-6-10 6V22a4 4 0 0 1 4-4Z"/><path d="M36 36h20M36 48h20M36 60h12"/>`) },
  { file: "icon-user.png", svg: icon(`<circle cx="40" cy="36" r="12"/><path d="M20 72c2-12 10-18 20-18s18 6 20 18"/><path d="M62 28h12M68 22v12"/>`) },
  { file: "icon-calendar.png", svg: icon(`<rect x="20" y="26" width="56" height="50" rx="8"/><path d="M20 42h56M34 18v14M62 18v14"/><path d="M36 56l8 8 16-16"/>`) },
  { file: "icon-lab.png", svg: icon(`<path d="M38 18h20M42 18v24L26 70a6 6 0 0 0 5 9h34a6 6 0 0 0 5-9L54 42V18"/><path d="M32 62h32"/><path d="M36 66h2M44 70h2"/>`) },
  { file: "icon-prescription.png", svg: icon(`<rect x="20" y="22" width="56" height="52" rx="10"/><path d="M30 38h36M30 50h18M30 62h26"/><path d="M58 52l8 8M66 52l-8 8"/>`) },
  { file: "icon-alert.png", svg: icon(`<path d="M48 20 82 76H14L48 20Z"/><path d="M48 40v18M48 66v2"/>`, "#FEF3C7", "#B45309") },
  { file: "icon-message.png", svg: icon(`<path d="M22 24h52a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H46L30 78V66h-8a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6Z"/><path d="M34 40h28M34 52h18"/>`) },
  { file: "icon-report.png", svg: icon(`<path d="M22 74h52"/><rect x="26" y="46" width="10" height="28" rx="2"/><rect x="43" y="32" width="10" height="42" rx="2"/><rect x="60" y="20" width="10" height="54" rx="2"/>`) },
  { file: "icon-security.png", svg: icon(`<path d="M48 18 74 28v18c0 16-10 26-26 32C32 72 22 62 22 46V28L48 18Z"/><path d="M38 48l7 7 14-15"/>`, "#E0F2FE", "#0369A1") },
  { file: "icon-billing.png", svg: icon(`<circle cx="48" cy="48" r="28"/><path d="M54 36a8 8 0 0 0-8-5c-6 0-10 4-10 9 0 12 18 4 18 15 0 5-4 9-10 9a9 9 0 0 1-9-6M48 24v6M48 66v6"/>`) },
];

for (const asset of assets) {
  const svg = asset.svg.includes("<svg") ? asset.svg : `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">${asset.svg}</svg>`;
  await sharp(Buffer.from(svg)).resize({ width: asset.width }).png({ compressionLevel: 9 }).toFile(path.join(outDir, asset.file));
  console.log(`generated ${path.relative(root, path.join(outDir, asset.file))}`);
}
