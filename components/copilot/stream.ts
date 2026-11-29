"use client";

/** Client-side NDJSON reader shared by the tenant Copilot chat surface. */

export type CopilotStreamPhase = "thinking" | "grounding" | "reviewing" | "writing";

export type CopilotStreamStatus = {
  phase: CopilotStreamPhase;
  message: string;
};

export class CopilotRequestError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "CopilotRequestError";
    this.status = status;
  }
}

function isStreamPhase(value: unknown): value is CopilotStreamPhase {
  return value === "thinking" || value === "grounding" || value === "reviewing" || value === "writing";
}

export async function postCopilotChatStream<TAnswer>({
  url,
  body,
  isAnswer,
  onStatus,
  onDelta,
}: {
  url: string;
  body: Record<string, unknown>;
  isAnswer: (value: unknown) => value is TAnswer;
  onStatus?: (status: CopilotStreamStatus) => void;
  onDelta?: (text: string) => void;
}): Promise<TAnswer> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify({ ...body, stream: true }),
  });

  const contentType = response.headers.get("content-type") || "";

  // Non-streaming servers (or explicit stream:false) still return JSON.
  if (!response.ok || !contentType.toLowerCase().includes("application/x-ndjson")) {
    const payload = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (!response.ok) {
      throw new CopilotRequestError(
        typeof payload?.error === "string" && payload.error
          ? payload.error
          : `Request failed (${response.status})`,
        response.status
      );
    }
    if (!isAnswer(payload)) {
      throw new CopilotRequestError("Copilot returned an unexpected response.");
    }
    return payload;
  }

  if (!response.body) {
    throw new CopilotRequestError("Copilot streaming is unavailable in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer: TAnswer | null = null;
  let streamError: CopilotRequestError | null = null;

  const handleEvent = (event: unknown) => {
    if (!event || typeof event !== "object") return;
    const value = event as Record<string, unknown>;

    if (value.type === "status") {
      if (isStreamPhase(value.phase) && typeof value.message === "string") {
        onStatus?.({ phase: value.phase, message: value.message });
      }
      return;
    }
    if (value.type === "delta") {
      if (typeof value.text === "string" && value.text) onDelta?.(value.text);
      return;
    }
    if (value.type === "answer") {
      if (isAnswer(value.answer)) answer = value.answer;
      return;
    }
    if (value.type === "error") {
      streamError = new CopilotRequestError(
        typeof value.error === "string" && value.error
          ? value.error
          : "Copilot could not answer that request.",
        typeof value.status === "number" ? value.status : undefined
      );
    }
  };

  const flushLines = (final = false) => {
    const lines = buffer.split("\n");
    buffer = final ? "" : lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        handleEvent(JSON.parse(trimmed) as unknown);
      } catch {
        // Ignore a malformed frame; the answer event remains authoritative.
      }
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      flushLines();
    }
    buffer += decoder.decode();
    flushLines(true);
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw streamError;
  if (!answer) throw new CopilotRequestError("Copilot did not return an answer.");
  return answer;
}
