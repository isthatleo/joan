import "server-only";

/**
 * NDJSON helpers for tenant Copilot chat. Only validated, user-facing answer
 * text is emitted as deltas; raw provider output never reaches this layer.
 */

export const COPILOT_NDJSON_HEADERS: HeadersInit = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Accel-Buffering": "no",
};

export type CopilotStreamPhase = "thinking" | "grounding" | "reviewing" | "writing";
export type CopilotResolvePhase = Extract<CopilotStreamPhase, "grounding" | "reviewing">;
export type CopilotPhaseEmitter = (phase: CopilotResolvePhase, message?: string) => void;

export type CopilotStreamEvent<TAnswer, TScope> =
  | { type: "status"; phase: CopilotStreamPhase; message: string }
  | { type: "delta"; text: string }
  | { type: "answer"; answer: TAnswer; historyScope: TScope }
  | { type: "done" }
  | { type: "error"; status: number; error: string };

/** An expected, client-safe failure (e.g. a scope/context rejection). */
export class CopilotStreamAbortError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "CopilotStreamAbortError";
    this.status = status;
  }
}

const encoder = new TextEncoder();
const MAX_ERROR_LENGTH = 300;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Splits validated answer text into small, word-boundary-friendly chunks. */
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

export function createCopilotChatStream<TAnswer, TScope>({
  phaseMessages,
  resolve,
  toError,
  answerText,
  delays,
}: {
  phaseMessages: Record<CopilotStreamPhase, string>;
  /** Runs the existing authorization/context/provider pipeline and returns the typed answer. */
  resolve: (emit: CopilotPhaseEmitter) => Promise<{ answer: TAnswer; historyScope: TScope }>;
  /** Maps unexpected errors to the existing short, server-safe error response. */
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
      const send = (event: CopilotStreamEvent<TAnswer, TScope>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      try {
        // Commit the first frame before any provider work so the UI can paint
        // the thinking state immediately.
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

        // The full typed object is authoritative; deltas are display-only.
        send({ type: "answer", answer, historyScope });
        send({ type: "done" });
      } catch (error) {
        if (error instanceof CopilotStreamAbortError) {
          send({ type: "error", status: error.status, error: error.message.slice(0, MAX_ERROR_LENGTH) });
        } else {
          const failure = await toError(error);
          send({
            type: "error",
            status: failure.status,
            error: String(failure.error || "Copilot could not complete the request.").slice(0, MAX_ERROR_LENGTH),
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

  return new Response(stream, { headers: COPILOT_NDJSON_HEADERS });
}
