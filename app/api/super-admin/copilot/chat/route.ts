import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/api/utils";
import { resolvePlatformCopilotActor } from "@/lib/platform-copilot/actor";
import { buildPlatformCopilotContext } from "@/lib/platform-copilot/context";
import {
  createPlatformChatSessionScope,
  matchesPlatformChatSessionScope,
  platformChatSessionScopeSchema,
} from "@/lib/platform-copilot/history-scope";
import {
  platformCopilotErrorEvent,
  platformCopilotErrorResponse,
} from "@/lib/platform-copilot/route-errors";
import { generatePlatformChatAnswer } from "@/lib/platform-copilot/service";
import { createPlatformChatStream } from "@/lib/platform-copilot/stream";
import {
  PLATFORM_CHAT_HISTORY_LIMIT,
  PLATFORM_CHAT_MESSAGE_MAX_LENGTH,
  PLATFORM_CHAT_REQUEST_MAX_LENGTH,
  type PlatformChatSessionScope,
  type PlatformCopilotAnswer,
} from "@/lib/platform-copilot/types";

const NO_STORE = { "Cache-Control": "no-store" };

const PHASE_MESSAGES = {
  thinking: "Reviewing the available platform metadata…",
  grounding: "Collecting allowlisted operational facts…",
  reviewing: "Checking read-only source references…",
  writing: "Drafting an operational summary…",
} as const;

// Strict shape: no patientId, queueId, tenantId, role, or write-action fields.
const requestSchema = z
  .object({
    message: z.string().trim().min(1).max(PLATFORM_CHAT_REQUEST_MAX_LENGTH),
    history: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1).max(PLATFORM_CHAT_MESSAGE_MAX_LENGTH),
        })
      )
      .max(PLATFORM_CHAT_HISTORY_LIMIT)
      .default([]),
    historyScope: platformChatSessionScopeSchema.optional(),
    // Opt-in streaming; omitted means stream for clients that negotiate NDJSON.
    stream: z.boolean().optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  const gate = await resolvePlatformCopilotActor(request);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status, headers: NO_STORE });
  }

  if (!checkRateLimit(`platform-copilot:${gate.actor.userId}`, 10, 60_000)) {
    return NextResponse.json(
      { error: "Too many platform copilot requests. Try again shortly." },
      { status: 429, headers: NO_STORE }
    );
  }

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid platform copilot request" }, { status: 400, headers: NO_STORE });
  }

  const expectedHistoryScope = createPlatformChatSessionScope(gate.actor.userId);
  if (
    body.history.length > 0 &&
    !matchesPlatformChatSessionScope(body.historyScope, expectedHistoryScope)
  ) {
    return NextResponse.json(
      { error: "Chat history belongs to a different Copilot session. Start a new chat." },
      { status: 400, headers: NO_STORE }
    );
  }

  const resolveAnswer = async (
    emit?: (phase: "grounding" | "reviewing", message?: string) => void
  ): Promise<{ answer: PlatformCopilotAnswer; historyScope: PlatformChatSessionScope }> => {
    emit?.("grounding", PHASE_MESSAGES.grounding);

    const context = await buildPlatformCopilotContext();
    const answer = await generatePlatformChatAnswer({
      context,
      message: body.message,
      history: body.history,
      actor: gate.actor,
    });

    emit?.("reviewing", PHASE_MESSAGES.reviewing);
    return { answer, historyScope: expectedHistoryScope };
  };

  const acceptsNdjson = (request.headers.get("accept") || "")
    .toLowerCase()
    .includes("application/x-ndjson");
  const wantsStream = body.stream !== false && acceptsNdjson;

  if (wantsStream) {
    return createPlatformChatStream({
      phaseMessages: PHASE_MESSAGES,
      resolve: async (emit) => {
        const result = await resolveAnswer(emit);
        return { answer: result.answer, historyScope: result.historyScope };
      },
      toError: (error) => platformCopilotErrorEvent(error, "super-admin/copilot/chat"),
      answerText: (answer) => answer.answer,
    });
  }

  try {
    const result = await resolveAnswer();
    return NextResponse.json(
      { ...result.answer, historyScope: result.historyScope },
      { headers: NO_STORE }
    );
  } catch (error) {
    return platformCopilotErrorResponse(error, "super-admin/copilot/chat");
  }
}
