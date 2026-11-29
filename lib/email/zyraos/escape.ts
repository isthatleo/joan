/**
 * HTML escaping for the email layer.
 *
 * Every template helper interpolates through `escapeHtml`/`attr`, so this is
 * the single place where the security boundary lives.
 *
 * WHY THIS CANNOT BE THE TEMPLATE ENGINE'S JOB
 * --------------------------------------------
 * These messages embed data that is user-authored or admin-authored:
 * broadcast subjects and bodies, workspace names, recipient names, visit notes,
 * enquiry descriptions. A broadcast body is stored as plain text and rendered
 * with `nl2br(escapeHtml(body))` — never as raw markup — so a body containing
 * `<script>` or `<img onerror=...>` is displayed as the literal characters the
 * person typed. That matters because a mail client executes script: an
 * unescaped broadcast body would be HTML injection running in the inbox of
 * every recipient on the distribution list, from the workspace's own domain.
 *
 * `escapeHtml` also escapes the characters that break *attribute* context, and
 * `safeHref` restricts link schemes, so a URL taken from the database cannot
 * smuggle in a `javascript:` or `data:` handler.
 */

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
};

/**
 * Escapes text for both element and quoted-attribute context.
 *
 * A single pass over the character class means an already-escaped `&` is never
 * double-escaped into `&amp;amp;`.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"'`]/g, (char) => HTML_ENTITIES[char] ?? char);
}

/** Attribute-position escaping. Identical rules, named for intent at call sites. */
export function attr(value: unknown): string {
  return escapeHtml(value);
}

/** Link schemes we are willing to emit. Everything else is rejected. */
const SAFE_SCHEMES = ["http:", "https:", "mailto:", "tel:"];

/**
 * Removes characters a URL parser ignores but a naive scheme check does not.
 *
 * "java\tscript:alert(1)" passes a `startsWith("javascript:")` test on some
 * sanitizers and is still executed by browsers, so a scheme is only trusted
 * after this filtering. Expressed as an explicit code-point filter rather than
 * a regex character class because these ranges (U+0000-U+0020, U+00A0,
 * U+200B-U+200D, U+FEFF) are far easier to audit as numbers than as an escape
 * sequence.
 */
function stripIgnorable(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20) continue;
    if (code === 0xa0) continue;
    if (code >= 0x200b && code <= 0x200d) continue;
    if (code === 0xfeff) continue;
    out += char;
  }
  return out;
}

/**
 * Returns a safe `href`, or `fallback` when the URL is unusable.
 *
 * A stored URL is untrusted input: an admin (or anyone who can write to the
 * `unsubscribe_url` / `signing_url` columns) could otherwise store
 * `javascript:alert(document.cookie)` and have it rendered as a live link in
 * every recipient's message. Bare `/path` links are resolved against `origin`
 * when one is supplied so the result is always absolute, which additionally
 * avoids Outlook resolving relative hrefs against nothing.
 */
export function safeHref(
  url: string | null | undefined,
  options: { origin?: string; fallback?: string } = {},
): string {
  const { origin, fallback = "" } = options;
  const raw = String(url ?? "").trim();
  if (!raw) return fallback;

  const cleaned = stripIgnorable(raw);
  if (!cleaned) return fallback;

  if (cleaned.startsWith("//")) {
    // Protocol-relative: inherit the origin's scheme, never an arbitrary one.
    return origin ? safeHref(`${schemeOf(origin)}${cleaned}`, { fallback }) : fallback;
  }

  if (cleaned.startsWith("/")) {
    if (!origin) return fallback;
    return safeHref(`${origin.replace(/\/+$/, "")}${cleaned}`, { fallback });
  }

  try {
    const parsed = new URL(cleaned);
    if (!SAFE_SCHEMES.includes(parsed.protocol.toLowerCase())) return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}

function schemeOf(origin: string): string {
  const match = /^([a-z][a-z0-9+.-]*:)/i.exec(origin.trim());
  return match ? match[1] : "https:";
}

/**
 * Truncates to a maximum length without splitting a surrogate pair.
 *
 * Subject headers are the real limit here: RFC 5322 caps a header line at 998
 * characters and several providers reject an over-long line outright rather
 * than truncating it, so subjects are cut at a word boundary by the send layer
 * using this.
 */
export function truncate(value: string, max: number): string {
  const text = String(value ?? "");
  if (text.length <= max) return text;
  const sliced = text.slice(0, Math.max(0, max - 1));
  // Do not leave a dangling low surrogate at the cut point.
  const last = sliced.charCodeAt(sliced.length - 1);
  const safe = last >= 0xd800 && last <= 0xdbff ? sliced.slice(0, -1) : sliced;
  return `${safe.replace(/\s+\S*$/, "")}…`;
}
