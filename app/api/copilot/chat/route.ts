import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/api/utils";
import { filterContextByAccess } from "@/lib/copilot/access";
import { resolveCopilotRequestContext } from "@/lib/copilot/actor";
import { buildQueryContext } from "@/lib/copilot/context";
import {
  copilotChatSessionScopeSchema,
  createCopilotChatSessionScope,
  matchesCopilotChatSessionScope,
} from "@/lib/copilot/history-scope";
import { copilotErrorEvent, copilotErrorResponse } from "@/lib/copilot/route-errors";
import { generateQueryAnswer } from "@/lib/copilot/service";
import { CopilotStreamAbortError, createCopilotChatStream } from "@/lib/copilot/stream";
import {
  COPILOT_CHAT_HISTORY_LIMIT,
  COPILOT_CHAT_MESSAGE_MAX_LENGTH,
  COPILOT_CHAT_REQUEST_MAX_LENGTH,
  type CopilotAnswer,
  type CopilotChatSessionScope,
} from "@/lib/copilot/types";

const NO_STORE = { "Cache-Control": "no-store" };

const PHASE_MESSAGES = {
  thinking: "Reviewing the records your role can access…",
  grounding: "Gathering authorized clinical facts…",
  reviewing: "Checking source references…",
  writing: "Drafting a grounded response…",
} as const;

const requestSchema = z
  .object({
    message: z.string().trim().min(1).max(COPILOT_CHAT_REQUEST_MAX_LENGTH),
    patientId: z.string().trim().min(1).max(200).optional(),
    queueId: z.string().trim().min(1).max(200).optional(),
    history: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1).max(COPILOT_CHAT_MESSAGE_MAX_LENGTH),
        })
      )
      .max(COPILOT_CHAT_HISTORY_LIMIT)
      .default([]),
    historyScope: copilotChatSessionScopeSchema.optional(),
    // Opt-in streaming; omitted means stream for clients that negotiate NDJSON.
    stream: z.boolean().optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  const gate = await resolveCopilotRequestContext(request.headers);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status, headers: NO_STORE });
  }

  const { actor, access } = gate;
  const scopeToAssignee = actor.isDoctor;

  if (!checkRateLimit(`copilot-chat:${actor.userId}`, 20, 60_000)) {
    return NextResponse.json(
      { error: "Too many copilot requests. Try again shortly." },
      { status: 429, headers: NO_STORE }
    );
  }

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid copilot chat request" }, { status: 400, headers: NO_STORE });
  }

  const allowedCategories = Array.from(access.allowedCategories).sort();
  const expectedHistoryScope = createCopilotChatSessionScope({
    tenantId: actor.tenantId,
    userId: actor.userId,
    patientId: body.patientId,
    queueId: body.queueId,
    scopeToAssignee,
    allowedCategories,
  });

  if (
    body.history.length > 0 &&
    !matchesCopilotChatSessionScope(body.historyScope, expectedHistoryScope)
  ) {
    return NextResponse.json(
      { error: "Chat history belongs to a different Copilot scope. Start a new chat." },
      { status: 400, headers: NO_STORE }
    );
  }

  const resolveAnswer = async (
    emit?: (phase: "grounding" | "reviewing", message?: string) => void
  ): Promise<
    | { ok: true; answer: CopilotAnswer; historyScope: CopilotChatSessionScope }
    | { ok: false; status: number; error: string }
  > => {
    emit?.("grounding", PHASE_MESSAGES.grounding);

    const copilotContext = await buildQueryContext({
      actorId: actor.userId,
      tenantId: actor.tenantId,
      patientId: body.patientId,
      queueId: body.queueId,
      scopeToAssignee,
    });

    if (!copilotContext) {
      return {
        ok: false,
        status: 404,
        error: scopeToAssignee
          ? "That patient is not in your assigned care scope."
          : "Patient not found in your tenant.",
      };
    }

    const filteredContext = filterContextByAccess(copilotContext, access);
    const answer = await generateQueryAnswer({
      context: filteredContext,
      question: body.message,
      actor,
      history: body.history,
      scope: {
        tenantId: actor.tenantId,
        userId: actor.userId,
        allowedCategories,
        factsReviewed: filteredContext.facts.length,
        scopeToAssignee,
      },
    });

    emit?.("reviewing", PHASE_MESSAGES.reviewing);
    return { ok: true, answer, historyScope: expectedHistoryScope };
  };

  const acceptsNdjson = (request.headers.get("accept") || "")
    .toLowerCase()
    .includes("application/x-ndjson");
  const wantsStream = body.stream !== false && acceptsNdjson;

  if (wantsStream) {
    return createCopilotChatStream({
      phaseMessages: PHASE_MESSAGES,
      resolve: async (emit) => {
        const result = await resolveAnswer(emit);
        if (!result.ok) throw new CopilotStreamAbortError(result.status, result.error);
        return { answer: result.answer, historyScope: result.historyScope };
      },
      toError: (error) => copilotErrorEvent(error, "copilot/chat"),
      answerText: (answer) => answer.answer,
    });
  }

  try {
    const result = await resolveAnswer();
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE });
    }
    return NextResponse.json(
      { ...result.answer, historyScope: result.historyScope },
      { headers: NO_STORE }
    );
  } catch (error) {
    return copilotErrorResponse(error, "copilot/chat");
  }
}
