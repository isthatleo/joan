import "server-only";

/**
 * NDJSON helpers for Platform Copilot chat. Kept separate from tenant Copilot
 * plumbing; only validated, user-facing answer text is emitted as deltas.
 */

export const PLATFORM_NDJSON_HEADERS: HeadersInit = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Accel-Buffering": "no",
};

export type PlatformStreamPhase = "thinking" | "grounding" | "reviewing" | "writing";
export type PlatformResolvePhase = Extract<PlatformStreamPhase, "grounding" | "reviewing">;
export type PlatformPhaseEmitter = (phase: PlatformResolvePhase, message?: string) => void;

export type PlatformStreamEvent<TAnswer, TScope> =
  | { type: "status"; phase: PlatformStreamPhase; message: string }
  | { type: "delta"; text: string }
  | { type: "answer"; answer: TAnswer; historyScope: TScope }
  | { type: "done" }
  | { type: "error"; status: number; error: string };

/** An expected, client-safe failure (e.g. an actor or context rejection). */
export class PlatformStreamAbortError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PlatformStreamAbortError";
    this.status = status;
  }
}

const encoder = new TextEncoder();
const MAX_ERROR_LENGTH = 300;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkText(text: string, size = 22): string[] {
  const words = text.match(/\S+\s*/g);
  if (!words || words.length === 0) return text ? [text] : [];

  const chunks: string[] = [];
  let current = "";
  for (const word of words) {
    if (current && current.length + word.length > size) {
      chunks.push(current);
      current = "";
    }
    current += word;
  }
  if (current) chunks.push(current);
  return chunks;
}

export function createPlatformChatStream<TAnswer, TScope>({
  phaseMessages,
  resolve,
  toError,
  answerText,
  delays,
}: {
  phaseMessages: Record<PlatformStreamPhase, string>;
  resolve: (emit: PlatformPhaseEmitter) => Promise<{ answer: TAnswer; historyScope: TScope }>;
  toError: (error: unknown) => Promise<{ status: number; error: string }> | { status: number; error: string };
  answerText: (answer: TAnswer) => string;
  delays?: { thinking?: number; writing?: number; chunk?: number };
}): Response {
  const thinkingDelay = delays?.thinking ?? 180;
  const writingDelay = delays?.writing ?? 140;
  const chunkDelay = delays?.chunk ?? 14;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: PlatformStreamEvent<TAnswer, TScope>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      try {
        send({ type: "status", phase: "thinking", message: phaseMessages.thinking });
        await wait(thinkingDelay);

        const { answer, historyScope } = await resolve((phase, message) => {
          send({ type: "status", phase, message: message || phaseMessages[phase] });
        });

        send({ type: "status", phase: "writing", message: phaseMessages.writing });
        await wait(writingDelay);

        for (const text of chunkText(answerText(answer))) {
          send({ type: "delta", text });
          await wait(chunkDelay);
        }

        send({ type: "answer", answer, historyScope });
        send({ type: "done" });
      } catch (error) {
        if (error instanceof PlatformStreamAbortError) {
          send({ type: "error", status: error.status, error: error.message.slice(0, MAX_ERROR_LENGTH) });
        } else {
          const failure = await toError(error);
          send({
            type: "error",
            status: failure.status,
            error: String(failure.error || "Platform Copilot could not complete the request.").slice(0, MAX_ERROR_LENGTH),
          });
        }
      } finally {
        if (!closed) {
          try {
            controller.close();
          } catch {
            // The client already disconnected.
          }
          closed = true;
        }
      }
    },
  });

  return new Response(stream, { headers: PLATFORM_NDJSON_HEADERS });
}
