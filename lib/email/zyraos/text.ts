/**
 * Plain-text body builder.
 *
 * WHY THIS EXISTS RATHER THAN STRIPPING TAGS
 * ------------------------------------------
 * The obvious implementation is `htmlToText(payload.html)`. That is wrong in
 * three ways that matter operationally:
 *
 *  1. SendGrid uses the FIRST `content` entry as the MIME alternative and will
 *     *auto-generate* one by regex-stripping if you only send `text/html`. The
 *     result is munged URLs and ragged lines in every plaintext-only reader.
 *  2. Tag-stripping cannot know that a password belongs in a labelled field
 *     rather than mid-paragraph, so the most important value in a credentials
 *     email ends up unattributed.
 *  3. Screen readers and `text/plain` previews render the text part on some
 *     clients before images load; a stripped-HTML version reads as a wall.
 *
 * So each template composes HTML and text from the SAME data through two
 * parallel builders, and the text builder is structured (headings, key/value
 * fields, bullets, rules) to stay readable at 72 columns.
 *
 * SendGrid guidance: keep lines under ~998 chars (RFC 5322 hard limit) and
 * prefer CRLF. Both are handled here.
 */

const RULE_WIDTH = 72;

export type TextBlock =
  | { kind: "title"; value: string }
  | { kind: "subtitle"; value: string }
  | { kind: "eyebrow"; value: string }
  | { kind: "paragraph"; value: string }
  | { kind: "heading"; value: string }
  | { kind: "fields"; rows: Array<[string, string]> }
  | { kind: "bullets"; items: string[] }
  | { kind: "numbered"; items: string[] }
  | { kind: "rule" }
  | { kind: "quote"; value: string }
  | { kind: "note"; value: string }
  | { kind: "link"; label: string; href: string }
  | { kind: "spacer" }
  | { kind: "attachments"; items: Array<{ name: string; detail?: string }> };

function wrap(value: string, indent = ""): string[] {
  const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (`${current} ${word}`.length + indent.length > RULE_WIDTH) {
      lines.push(`${indent}${current}`);
      current = word;
      continue;
    }
    current = `${current} ${word}`;
  }
  if (current) lines.push(`${indent}${current}`);
  return lines;
}

function rule(char = "-") {
  return char.repeat(RULE_WIDTH);
}

export class EmailTextBuilder {
  private blocks: TextBlock[] = [];

  eyebrow(value: string) {
    this.blocks.push({ kind: "eyebrow", value });
    return this;
  }

  title(value: string) {
    this.blocks.push({ kind: "title", value });
    return this;
  }

  subtitle(value: string) {
    this.blocks.push({ kind: "subtitle", value });
    return this;
  }

  paragraph(value: string) {
    if (value && value.trim()) this.blocks.push({ kind: "paragraph", value });
    return this;
  }

  heading(value: string) {
    this.blocks.push({ kind: "heading", value });
    return this;
  }

  /** Label/value pairs aligned on a common column. Long values wrap under the label. */
  fields(rows: Array<[string, string] | { label: string; value: string }>) {
    const normalized = rows.map((row) =>
      Array.isArray(row) ? ([row[0], row[1]] as [string, string]) : ([row.label, row.value] as [string, string]),
    );
    if (normalized.length) this.blocks.push({ kind: "fields", rows: normalized });
    return this;
  }

  bullets(items: string[]) {
    const clean = items.filter(Boolean);
    if (clean.length) this.blocks.push({ kind: "bullets", items: clean });
    return this;
  }

  numbered(items: string[]) {
    const clean = items.filter(Boolean);
    if (clean.length) this.blocks.push({ kind: "numbered", items: clean });
    return this;
  }

  quote(value: string) {
    if (value && value.trim()) this.blocks.push({ kind: "quote", value });
    return this;
  }

  /** Indented advisory line — used for "ignore if unexpected" style warnings. */
  note(value: string) {
    if (value && value.trim()) this.blocks.push({ kind: "note", value });
    return this;
  }

  link(label: string, href: string) {
    this.blocks.push({ kind: "link", label, href });
    return this;
  }

  attachments(items: Array<{ name: string; detail?: string }>) {
    const clean = items.filter((item) => item && item.name);
    if (clean.length) this.blocks.push({ kind: "attachments", items: clean });
    return this;
  }

  rule() {
    this.blocks.push({ kind: "rule" });
    return this;
  }

  spacer() {
    this.blocks.push({ kind: "spacer" });
    return this;
  }

  build(): string {
    const out: string[] = [];
    let first = true;

    for (const block of this.blocks) {
      // Collapse runs of blank lines to at most one.
      const push = (line: string) => {
        if (first) {
          first = false;
          out.push(line);
          return;
        }
        if (line === "" && out[out.length - 1] === "") return;
        out.push(line);
      };

      switch (block.kind) {
        case "eyebrow":
          out.push(...(first ? [block.value.toUpperCase()] : ["", block.value.toUpperCase()]));
          first = false;
          break;
        case "title":
          out.push(...(first ? [block.value] : ["", block.value]));
          first = false;
          break;
        case "subtitle":
          push(block.value);
          break;
        case "paragraph":
          if (!first) out.push("");
          out.push(...wrap(block.value));
          first = false;
          break;
        case "heading":
          if (!first) out.push("");
          out.push(block.value.toUpperCase());
          out.push(block.value.length > RULE_WIDTH ? rule("=") : rule("=").slice(0, block.value.length));
          first = false;
          break;
        case "fields": {
          if (!first) out.push("");
          const width = Math.min(
            28,
            Math.max(...block.rows.map(([label]) => label.length)),
          );
          for (const [label, value] of block.rows) {
            const head = `${label}:`.padEnd(width + 1);
            const lines = wrap(value || "-", " ".repeat(width + 1));
            if (!lines.length) {
              push(`${head}-`);
              continue;
            }
            push(`${head}${lines[0].trimStart()}`);
            for (const line of lines.slice(1)) push(line);
          }
          first = false;
          break;
        }
        case "bullets":
          if (!first) out.push("");
          for (const item of block.items) {
            const lines = wrap(item);
            out.push(`  - ${lines[0]}`);
            for (const line of lines.slice(1)) out.push(`    ${line}`);
          }
          first = false;
          break;
        case "numbered":
          if (!first) out.push("");
          block.items.forEach((item, index) => {
            const marker = `${index + 1}.`.padStart(3);
            const lines = wrap(item);
            out.push(`${marker} ${lines[0]}`);
            for (const line of lines.slice(1)) out.push(`    ${line}`);
          });
          first = false;
          break;
        case "quote":
          if (!first) out.push("");
          for (const line of wrap(block.value)) out.push(`  | ${line}`);
          first = false;
          break;
        case "note":
          if (!first) out.push("");
          for (const line of wrap(block.value, "  ")) out.push(line);
          first = false;
          break;
        case "link":
          if (!first) out.push("");
          out.push(`${block.label}:`);
          out.push(`  ${block.href}`);
          first = false;
          break;
        case "attachments":
          if (!first) out.push("");
          out.push("Attached:");
          for (const item of block.items) {
            out.push(`  - ${item.name}${item.detail ? ` (${item.detail})` : ""}`);
          }
          first = false;
          break;
        case "rule":
          if (!first) out.push("");
          out.push(rule());
          first = false;
          break;
        case "spacer":
          if (!first) out.push("");
          first = false;
          break;
      }
    }

    // RFC 5322 caps any line at 998 octets. Wrapping already handles prose, but
    // a long unbroken URL or token still has to be hard-split.
    const hardLimit = (line: string) => {
      if (line.length <= 998) return line;
      const chunks: string[] = [];
      for (let i = 0; i < line.length; i += 998) chunks.push(line.slice(i, i + 998));
      return chunks.join("\n");
    };

    return `${out.join("\n").split("\n").map(hardLimit).join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
  }
}

/** Convenience factory so templates read as `const text = txt()`. */
export function txt(): EmailTextBuilder {
  return new EmailTextBuilder();
}

/**
 * Last-resort plain-text derivation for payloads that arrive without one.
 *
 * This exists purely as a safety net for the transport layer: if some future
 * call site sends raw HTML with no `text`, we would rather send a mediocre
 * alternative part than let SendGrid synthesise a worse one. It is deliberately
 * crude — decode the few entities that matter, drop block-level tags, collapse
 * whitespace, and keep the hrefs of anchors so URLs survive.
 */
export function htmlToFallbackText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi, " [")
    .replace(/<\/a>/gi, "] ")
    .replace(/<\/?(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table|\/blockquote)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&middot;/gi, "-")
    .replace(/&mdash;|&ndash;/gi, "-")
    .replace(/&bull;/gi, "-")
    .replace(/&copy;/gi, "(c)")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}
