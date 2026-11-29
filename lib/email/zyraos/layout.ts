/**
 * The shared message skeleton.
 *
 * Thirteen independent templates that each reinvented "accent bar, masthead,
 * hero, body, system information, footer" would drift apart within a month — one
 * would lose the attribution line, another would add a second unsubscribe
 * block. So the skeleton lives here and each template supplies only its own
 * ordered body fragments and its own copy.
 *
 * What the skeleton guarantees for every message:
 *   - category accent bar, so message types are distinguishable at a glance
 *   - workspace-or-Joan masthead, per the branding rule in `context.ts`
 *   - a single hero with title + optional subtitle + optional lead paragraph
 *   - the system-information panel (reference, timestamp, tenant, residency)
 *   - a footer with the sender identity, attribution, support and the
 *     "why you received this" line
 *   - an unsubscribe link ONLY when the template explicitly supplies one
 */

import {
  accentBar,
  brandHeader,
  emailDocument,
  emailFooter,
  formatTimestamp,
  heroBlock,
  para,
  systemMetadata,
} from "./components";
import type { EmailContext } from "./context";

export type MessageLayout = {
  ctx: EmailContext;
  /** Hidden inbox-preview text. */
  preheader: string;
  title: string;
    subtitle?: string;
  /** Kicker text passed through to the masthead band (optional). */
  kicker?: string;
  /** Opening sentence, rendered at the larger reading size. */
  lead?: string;
  /** Ordered body fragments, already composed from `components`. */
  body: string[];
  /** Footer "why you received this". Required — see `emailFooter`. */
  reason: string;
  /** Bulk mail only. */
  unsubscribeUrl?: string | null;
  footerNote?: string;
  metadata?: Array<{ label: string; value: string; mono?: boolean }>;
  darkSupport?: boolean;
};

/** Assembles the fragments into the final document. */
export function composeMessage(layout: MessageLayout): string {
  const { ctx, body, metadata } = layout;
  return emailDocument({
    ctx,
    preheader: layout.preheader,
    title: layout.title,
    darkSupport: layout.darkSupport,
    content: [
      accentBar(ctx),
      brandHeader(ctx, layout.subtitle ? { kicker: layout.subtitle } : layout.kicker ? { kicker: layout.kicker } : undefined),
      heroBlock(ctx, { title: layout.title }),
      layout.lead ? para(layout.lead, { lead: true }) : "",
      ...body.filter(Boolean),
      systemMetadata(ctx, metadata || []),
      emailFooter(ctx, {
        reason: layout.reason,
        unsubscribeUrl: layout.unsubscribeUrl,
        note: layout.footerNote,
      }),
    ].join(""),
  });
}

/**
 * Shared footer note.
 *
 * Stated in every message because a workspace portal address and a "you now have
 * access" claim are exactly the pair of facts a recipient should verify before
 * acting, and a genuine one will always contain both.
 */
export const VERIFY_SENDER_NOTE =
  "If this message reached you in error, or you were not expecting it, you can safely ignore it. No account changes are made by opening an email.";


/** Convenience for the extremely common "sent at" audit row. */
export function sentAtRow(when: string | Date | null | undefined) {
  const iso = when instanceof Date ? when.toISOString() : when || null;
  return iso ? [{ label: "Event time", value: formatTimestamp(iso), mono: true }] : [];
}
