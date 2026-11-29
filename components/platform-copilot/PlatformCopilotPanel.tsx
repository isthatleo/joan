"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  ClipboardList,
  HeartPulse,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useSessionChatState } from "@/hooks/use-session-chat";
import { useAuthStore } from "@/stores/auth";
import {
  PlatformRequestError,
  postPlatformChatStream,
  type PlatformStreamPhase,
} from "./stream";
import {
  PLATFORM_CHAT_HISTORY_LIMIT,
  PLATFORM_CHAT_SCOPE_VERSION,
  platformSourceRefKey,
  type PlatformChatMessage,
  type PlatformChatSessionScope,
  type PlatformCopilotAnswer,
  type PlatformCopilotSourceRef,
} from "@/lib/platform-copilot/types";

export type PlatformCopilotPanelProps = {
  sessionKey?: string;
};

type ChatMessage =
  | { id: string; role: "user"; content: string; createdAt: string }
  | { id: string; role: "assistant"; answer: PlatformCopilotAnswer; createdAt: string }
  | { id: string; role: "error"; content: string; createdAt: string };

type RetryState = {
  message: string;
  history: PlatformChatMessage[];
  scope?: PlatformChatSessionScope;
};

/** Ephemeral, never persisted: replaced by the authoritative answer event. */
type StreamingState = {
  id: string;
  phase: PlatformStreamPhase;
  message: string;
  text: string;
  createdAt: string;
};

const MAX_STORED_MESSAGES = 20;
const SUGGESTED_PROMPTS = [
  "What is the current tenant and user footprint?",
  "Summarize open billing items without patient details.",
  "Which platform areas need operational attention?",
];

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isHistoryScope(value: unknown): value is PlatformChatSessionScope {
  if (!value || typeof value !== "object") return false;
  const scope = value as Partial<PlatformChatSessionScope>;
  return (
    scope.version === PLATFORM_CHAT_SCOPE_VERSION &&
    typeof scope.actorId === "string" &&
    scope.access === "platform" &&
    scope.dataLayer === "platform_operations+read_only_clinical_metadata"
  );
}

function isPlatformAnswer(value: unknown): value is PlatformCopilotAnswer {
  if (!value || typeof value !== "object") return false;
  const answer = value as Partial<PlatformCopilotAnswer>;
  return (
    typeof answer.answer === "string" &&
    typeof answer.generatedAt === "string" &&
    Array.isArray(answer.keyPoints) &&
    Array.isArray(answer.sourceRefs) &&
    Array.isArray(answer.limitations) &&
    Boolean(answer.scope) &&
    (answer.historyScope === undefined || isHistoryScope(answer.historyScope))
  );
}

function sanitizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: ChatMessage[] = [];

  for (const item of value.slice(-MAX_STORED_MESSAGES)) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const createdAt = typeof candidate.createdAt === "string" ? candidate.createdAt : new Date().toISOString();

    if (candidate.role === "user" && typeof candidate.content === "string") {
      messages.push({
        id: typeof candidate.id === "string" ? candidate.id : createId(),
        role: "user",
        content: candidate.content.slice(0, 1000),
        createdAt,
      });
      continue;
    }
    if (candidate.role === "assistant" && isPlatformAnswer(candidate.answer)) {
      messages.push({
        id: typeof candidate.id === "string" ? candidate.id : createId(),
        role: "assistant",
        answer: candidate.answer,
        createdAt,
      });
    }
  }

  return messages;
}

function toApiHistory(messages: ChatMessage[]): PlatformChatMessage[] {
  return messages
    .filter((message): message is Extract<ChatMessage, { role: "user" | "assistant" }> =>
      message.role !== "error"
    )
    .slice(-PLATFORM_CHAT_HISTORY_LIMIT)
    .map((message) =>
      message.role === "user"
        ? { role: "user" as const, content: message.content }
        : { role: "assistant" as const, content: message.answer.answer }
    );
}

function latestHistoryScope(messages: ChatMessage[]): PlatformChatSessionScope | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "assistant" && message.answer.historyScope) {
      return message.answer.historyScope;
    }
  }
  return undefined;
}

function formatTime(value: string): string {
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function friendlyPlatformError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : fallback;
  const status = error instanceof PlatformRequestError ? error.status : undefined;
  if (status === 400 && /history|scope|session/i.test(raw)) {
    return /start a new chat/i.test(raw) ? raw : `${raw} Start a new chat.`;
  }
  return raw || fallback;
}

function SourceChips({ refs }: { refs: PlatformCopilotSourceRef[] }) {
  if (refs.length === 0) return null;
  return (
    <div className="copilot-sources">
      {refs.map((ref) => (
        <span
          key={platformSourceRefKey(ref)}
          className="copilot-source-chip"
        >
          <Activity className="h-3 w-3 shrink-0 opacity-70" />
          {ref.label || ref.table}
        </span>
      ))}
    </div>
  );
}

export function PlatformCopilotPanel({ sessionKey }: PlatformCopilotPanelProps) {
  const { user } = useAuthStore();
  const [messages, setMessages] = useSessionChatState<ChatMessage[]>(
    sessionKey || `platform-copilot:${user?.id || user?.email || "anonymous"}`,
    [],
    sanitizeMessages
  );
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<RetryState | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, streaming]);

  const sendMessage = async (rawValue: string, replay?: RetryState) => {
    const message = rawValue.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!message || isSending) return;

    const history = replay?.history ?? toApiHistory(messages);
    const scope = replay?.scope ?? latestHistoryScope(messages);
    if (!replay) {
      setMessages((current) => [
        ...current,
        { id: createId(), role: "user", content: message, createdAt: new Date().toISOString() },
      ]);
    }

    setDraft("");
    setError(null);
    setIsSending(true);
    setStreaming({
      id: createId(),
      phase: "thinking",
      message: "Reviewing the available platform metadata…",
      text: "",
      createdAt: new Date().toISOString(),
    });

    try {
      const answer = await postPlatformChatStream<PlatformCopilotAnswer>({
        url: "/api/super-admin/copilot/chat",
        body: { message, history, historyScope: scope },
        isAnswer: isPlatformAnswer,
        onStatus: (status) =>
          setStreaming((current) =>
            current ? { ...current, phase: status.phase, message: status.message } : current
          ),
        onDelta: (chunk) =>
          setStreaming((current) => (current ? { ...current, text: current.text + chunk } : current)),
      });
      setMessages((current) => [
        ...current,
        { id: createId(), role: "assistant", answer, createdAt: new Date().toISOString() },
      ]);
      setStreaming(null);
      setRetry(null);
    } catch (sendError) {
      const messageText = friendlyPlatformError(sendError, "Platform Copilot could not answer that request.");
      setError(messageText);
      setRetry({ message, history, scope });
      setStreaming(null);
      setMessages((current) => [
        ...current,
        { id: createId(), role: "error", content: messageText, createdAt: new Date().toISOString() },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const retryMessage = () => {
    if (!retry || isSending) return;
    setMessages((current) => current.filter((item) => item.role !== "error"));
    void sendMessage(retry.message, retry);
  };

  const clearChat = () => {
    setMessages([]);
    setRetry(null);
    setError(null);
    setDraft("");
    setStreaming(null);
  };

  return (
    <div data-tone="platform" className="copilot-surface">
      <div className="copilot-header">
        <span className="copilot-icon">
          <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" />
        </span>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">Platform Copilot chat</h3>
            <span className="copilot-badge">
              Read-only
            </span>
          </div>
          <p className="copilot-caption mt-1">
            Platform operations metadata only. No patient details, note text, or write actions.
          </p>
        </div>
        <button
          type="button"
          onClick={clearChat}
          disabled={messages.length === 0 || isSending}
          title="Clear chat"
          aria-label="Clear chat"
          className="copilot-icon-button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Platform Copilot conversation"
        className="copilot-log scrollbar-thin"
      >
        {messages.length === 0 ? (
          <p className="copilot-empty">
            Ask about platform operations. History stays in this browser tab only.
          </p>
        ) : (
          messages.map((message) => {
            if (message.role === "user") {
              return (
                <div key={message.id} className="copilot-bubble-user">
                  <p className="whitespace-pre-wrap leading-6">{message.content}</p>
                  <p>{formatTime(message.createdAt)}</p>
                </div>
              );
            }

            if (message.role === "error") {
              return (
                <div key={message.id} className="copilot-bubble-error">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{message.content}</span>
                  </div>
                </div>
              );
            }

            const answer = message.answer;
            return (
              <div key={message.id} className="copilot-bubble-assistant">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="copilot-badge inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3 w-3" />
                    Platform Copilot
                  </p>
                  <p className="copilot-caption">
                    {answer.scope.factsReviewed} metadata facts · {formatTime(message.createdAt)}
                  </p>
                </div>
                <p className="mt-2 text-[13px] leading-6 text-foreground sm:text-sm">{answer.answer}</p>
                {answer.keyPoints.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {answer.keyPoints.map((point, index) => (
                      <li key={`platform-point-${message.id}-${index}`} className="flex gap-1.5 text-xs text-foreground/85">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-slate-600 dark:text-slate-300" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2">
                  <SourceChips refs={answer.sourceRefs} />
                </div>
                <p className="copilot-caption mt-2">{answer.limitations.join(" ")}</p>
              </div>
            );
          })
        )}

        {streaming && (
          <div className="copilot-bubble-assistant copilot-bubble-streaming" role="status">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="copilot-badge copilot-badge-working inline-flex items-center gap-1.5">
                <HeartPulse className="h-3 w-3 animate-pulse" />
                Platform Copilot
              </p>
              <p className="copilot-caption">{formatTime(streaming.createdAt)}</p>
            </div>

            {streaming.text ? (
              <>
                <p className="copilot-stream-text">
                  {streaming.text}
                  <span className="copilot-caret" aria-hidden="true" />
                </p>
                <p className="copilot-caption copilot-phase-line mt-2">
                  <ClipboardList className="h-3 w-3 shrink-0 opacity-70" />
                  {streaming.message}
                </p>
              </>
            ) : (
              <div className="copilot-thinking">
                <span className="copilot-thinking-icon">
                  <ClipboardList className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground sm:text-[13px]">{streaming.message}</p>
                  <p className="copilot-caption mt-0.5">Read-only metadata only. No write actions.</p>
                  <span className="copilot-thinking-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="copilot-composer">
        <div className="copilot-suggestions">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setDraft(prompt)}
              className="copilot-chip"
            >
              <ChevronRight className="h-3 w-3" />
              {prompt}
            </button>
          ))}
        </div>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendMessage(draft);
            }
          }}
          rows={2}
          maxLength={500}
          placeholder="Ask about platform operations… Enter to send, Shift+Enter for a new line."
          className="copilot-textarea"
        />
        <div className="copilot-actions">
          <button
            type="button"
            onClick={() => void sendMessage(draft)}
            disabled={!draft.trim() || isSending}
            className="copilot-btn-primary"
          >
            {isSending ? <HeartPulse className="h-4 w-4 animate-pulse" /> : <Send className="h-4 w-4" />}
            {isSending ? "Reviewing platform metadata…" : "Send message"}
          </button>
          {retry && (
            <button
              type="button"
              onClick={retryMessage}
              disabled={isSending}
              className="copilot-btn-secondary"
            >
              <RotateCcw className="h-4 w-4" />
              Retry last message
            </button>
          )}
          <p className="copilot-caption">
            Read-only. Verify operational details in the relevant admin page.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="copilot-alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
