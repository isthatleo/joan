"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardList,
  FlaskConical,
  HeartPulse,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { useSessionChatState } from "@/hooks/use-session-chat";
import { useTenantPath } from "@/hooks/useTenantPath";
import { useAuthStore } from "@/stores/auth";
import {
  CopilotRequestError,
  postCopilotChatStream,
  type CopilotStreamPhase,
} from "./stream";
import {
  COPILOT_CHAT_HISTORY_LIMIT,
  COPILOT_CHAT_SCOPE_VERSION,
  DEFAULT_HANDOFF_QUESTION,
  DEFAULT_QUERY_PROMPT,
  sourceRefKey,
  type CopilotAnswer,
  type CopilotChatMessage,
  type CopilotChatSessionScope,
  type CopilotHandoff,
  type CopilotNoteFocus,
  type CopilotNoteInsight,
  type CopilotPriority,
  type CopilotSourceRef,
} from "@/lib/copilot/types";

export type CopilotPanelProps = {
  patientId?: string;
  queueId?: string;
  onAddToNote?: (text: string, focus: CopilotNoteFocus) => void;
  variant?: "full" | "note";
  sessionKey?: string;
};

type ChatMessage =
  | { id: string; role: "user"; content: string; createdAt: string }
  | { id: string; role: "assistant"; answer: CopilotAnswer; createdAt: string }
  | {
      id: string;
      role: "error";
      content: string;
      createdAt: string;
    };

type RetryState = {
  message: string;
  history: CopilotChatMessage[];
  scope?: CopilotChatSessionScope;
};

/** Ephemeral, never persisted: replaced by the authoritative answer event. */
type StreamingState = {
  id: string;
  phase: CopilotStreamPhase;
  message: string;
  text: string;
  createdAt: string;
};

const MAX_STORED_MESSAGES = 20;

const SUGGESTED_PROMPTS = [
  DEFAULT_QUERY_PROMPT,
  "Which abnormal lab results need review?",
  "Which prescriptions need attention?",
];

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data as T;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isHistoryScope(value: unknown): value is CopilotChatSessionScope {
  if (!value || typeof value !== "object") return false;
  const scope = value as Partial<CopilotChatSessionScope>;
  return (
    scope.version === COPILOT_CHAT_SCOPE_VERSION &&
    typeof scope.tenantId === "string" &&
    typeof scope.userId === "string" &&
    (scope.patientId === null || typeof scope.patientId === "string") &&
    (scope.queueId === null || typeof scope.queueId === "string") &&
    typeof scope.scopeToAssignee === "boolean" &&
    Array.isArray(scope.allowedCategories)
  );
}

function isCopilotAnswer(value: unknown): value is CopilotAnswer {
  if (!value || typeof value !== "object") return false;
  const answer = value as Partial<CopilotAnswer>;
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
      messages.push({ id: typeof candidate.id === "string" ? candidate.id : createId(), role: "user", content: candidate.content.slice(0, 1000), createdAt });
      continue;
    }
    if (candidate.role === "assistant" && isCopilotAnswer(candidate.answer)) {
      messages.push({ id: typeof candidate.id === "string" ? candidate.id : createId(), role: "assistant", answer: candidate.answer, createdAt });
    }
  }

  return messages;
}

function toApiHistory(messages: ChatMessage[]): CopilotChatMessage[] {
  return messages
    .filter((message): message is Extract<ChatMessage, { role: "user" | "assistant" }> =>
      message.role !== "error"
    )
    .slice(-COPILOT_CHAT_HISTORY_LIMIT)
    .map((message) =>
      message.role === "user"
        ? { role: "user" as const, content: message.content }
        : { role: "assistant" as const, content: message.answer.answer }
    );
}

function latestHistoryScope(messages: ChatMessage[]): CopilotChatSessionScope | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "assistant" && message.answer.historyScope) {
      return message.answer.historyScope;
    }
  }
  return undefined;
}

function priorityTone(priority: CopilotPriority): string {
  if (priority === "critical") return "bg-rose-500/10 text-rose-700 dark:text-rose-300";
  if (priority === "urgent") return "bg-amber-500/10 text-amber-700 dark:text-amber-300";
  if (priority === "info") return "bg-sky-500/10 text-sky-700 dark:text-sky-300";
  return "bg-muted text-muted-foreground";
}

function formatTime(value: string): string {
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function friendlyCopilotError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : fallback;
  const status = error instanceof CopilotRequestError ? error.status : undefined;
  if (status === 400 && /history|scope|session/i.test(raw)) {
    return /start a new chat/i.test(raw) ? raw : `${raw} Start a new chat.`;
  }
  return raw || fallback;
}

function SourceChips({ refs }: { refs: CopilotSourceRef[] }) {
  if (refs.length === 0) return null;
  return (
    <div className="copilot-sources">
      {refs.map((ref) => (
        <span
          key={sourceRefKey(ref)}
          className="copilot-source-chip"
        >
          <Activity className="h-3 w-3 shrink-0 opacity-70" />
          {ref.label || ref.table}
        </span>
      ))}
    </div>
  );
}

export function CopilotPanel({ patientId, queueId, onAddToNote, variant = "full", sessionKey }: CopilotPanelProps) {
  const tenantPath = useTenantPath();
  const { user } = useAuthStore();
  const identity = user?.id || user?.email || "anonymous";
  const tenant = user?.tenantId || user?.hospitalId || "global";
  const storageKey =
    sessionKey || `copilot-chat:${identity}:${tenant}:${patientId || "all"}:${queueId || "all"}`;
  const [messages, setMessages] = useSessionChatState<ChatMessage[]>(storageKey, [], sanitizeMessages);
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState(DEFAULT_HANDOFF_QUESTION);
  const [focus, setFocus] = useState<CopilotNoteFocus>("assessment");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<RetryState | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [insightAdded, setInsightAdded] = useState(false);
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, streaming]);

  const handoffMutation = useMutation<CopilotHandoff, Error, string>({
    mutationFn: (value) => postJson<CopilotHandoff>("/api/copilot/handoff", { question: value }),
    onSuccess: () => setError(null),
    onError: (mutationError) => setError(mutationError.message),
  });

  const insightMutation = useMutation<CopilotNoteInsight, Error, CopilotNoteFocus>({
    mutationFn: (value) =>
      postJson<CopilotNoteInsight>("/api/copilot/insight", {
        patientId,
        queueId,
        focus: value,
      }),
    onSuccess: () => {
      setError(null);
      setInsightAdded(false);
    },
    onError: (mutationError) => setError(mutationError.message),
  });

  const showHandoff = variant === "full";
  const canGenerateInsight = Boolean(patientId && queueId);
  const handoff = handoffMutation.data;
  const insight = insightMutation.data;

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
      message: "Reviewing the records your role can access…",
      text: "",
      createdAt: new Date().toISOString(),
    });

    try {
      const answer = await postCopilotChatStream<CopilotAnswer>({
        url: "/api/copilot/chat",
        body: {
          message,
          history,
          historyScope: scope,
          patientId,
          queueId,
        },
        isAnswer: isCopilotAnswer,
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
      const messageText = friendlyCopilotError(sendError, "Copilot could not answer that request.");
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
    <div data-tone="tenant" className="copilot-surface">
      <div className="copilot-header">
        <span className="copilot-icon">
          <Stethoscope className="h-4 w-4 sm:h-5 sm:w-5" />
        </span>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">AI Copilot chat</h3>
            <span className="copilot-badge">
              Tenant scope
            </span>
          </div>
          <p className="copilot-caption mt-1">
            {showHandoff
              ? "Ask follow-ups about patients in your scope. Every turn is rebuilt from authorized records; general medical questions are declined."
              : "Ask about this patient or generate draft note text. Only authorized records are used; review before adding it to the note."}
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
        aria-label="Copilot conversation"
        className="copilot-log scrollbar-thin"
      >
        {messages.length === 0 ? (
          <p className="copilot-empty">
            Start a conversation. History stays in this browser tab and is cleared when the session ends.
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
                    <Stethoscope className="h-3 w-3" />
                    Copilot
                  </p>
                  <p className="copilot-caption">
                    {answer.scope.factsReviewed} authorized facts · {formatTime(message.createdAt)}
                  </p>
                </div>
                <p className="mt-2 text-[13px] leading-6 text-foreground sm:text-sm">{answer.answer}</p>
                {answer.keyPoints.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {answer.keyPoints.map((point, index) => (
                      <li key={`answer-point-${message.id}-${index}`} className="flex gap-1.5 text-xs text-foreground/85">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-orange-600" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2">
                  <SourceChips refs={answer.sourceRefs} />
                </div>
                <p className="copilot-caption mt-2">
                  Scope: {answer.scope.allowedCategories.join(", ") || "no clinical categories"}
                </p>
                <p className="copilot-caption mt-1">{answer.limitations.join(" ")}</p>
              </div>
            );
          })
        )}

        {streaming && (
          <div className="copilot-bubble-assistant copilot-bubble-streaming" role="status">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="copilot-badge copilot-badge-working inline-flex items-center gap-1.5">
                <HeartPulse className="h-3 w-3 animate-pulse" />
                Copilot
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
                  <Stethoscope className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground sm:text-[13px]">{streaming.message}</p>
                  <p className="copilot-caption mt-0.5">Only in-scope records are considered.</p>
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
          placeholder="Ask a follow-up… Enter to send, Shift+Enter for a new line."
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
            {isSending ? "Reviewing your records…" : "Send message"}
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
            Answers are decision support only. Open the linked source records and confirm every detail before acting.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="copilot-alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showHandoff && (
        <div className="copilot-section space-y-3">
          <p className="copilot-badge">
            Shift handoff
          </p>
          <div className="copilot-suggestions">
            <button
              type="button"
              onClick={() => setQuestion(DEFAULT_HANDOFF_QUESTION)}
              className="copilot-chip"
            >
              <ChevronRight className="h-3.5 w-3.5" />
              {DEFAULT_HANDOFF_QUESTION}
            </button>
          </div>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ask for a handoff summary..."
            className="copilot-textarea"
          />
          <button
            type="button"
            onClick={() => handoffMutation.mutate(question)}
            disabled={!question.trim() || handoffMutation.isPending}
            className="copilot-btn-primary"
          >
            {handoffMutation.isPending ? <HeartPulse className="h-4 w-4 animate-pulse" /> : <ClipboardList className="h-4 w-4" />}
            {handoffMutation.isPending ? "Preparing handoff…" : "Generate handoff summary"}
          </button>

          {handoff && (
            <div className="copilot-card space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{handoff.title}</p>
                  <p className="copilot-caption mt-0.5">
                    {handoff.factsReviewed} source facts · generated {formatTime(handoff.generatedAt)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  <ShieldCheck className="h-3 w-3" />
                  Grounded
                </span>
              </div>

              <p className="text-sm leading-6 text-foreground/85">{handoff.summary}</p>

              {handoff.cases.length > 0 ? (
                <div className="space-y-2">
                  {handoff.cases.map((item, index) => (
                    <div key={`${item.patientId}-${index}`} className="rounded-xl border border-border bg-background/70 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-foreground">{item.patientName}</p>
                          <p className="text-xs text-muted-foreground">{item.reason}</p>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${priorityTone(item.priority)}`}>
                          {item.priority}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.whyItMatters}</p>
                      {item.recommendedActions.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {item.recommendedActions.map((action, actionIndex) => (
                            <li key={`${item.patientId}-action-${actionIndex}`} className="flex gap-1.5 text-xs text-foreground/85">
                              <Check className="mt-0.5 h-3 w-3 shrink-0 text-orange-600" />
                              <span>{action}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <Link
                          href={tenantPath(`/doctor/patients/${item.patientId}`)}
                          className="rounded-md border border-border px-2 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
                        >
                          Patient
                        </Link>
                        <Link
                          href={tenantPath(`/doctor/analytics/my-patients/${item.patientId}`)}
                          className="rounded-md border border-border px-2 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
                        >
                          History
                        </Link>
                        <SourceChips refs={item.sourceRefs} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border bg-background/60 px-3 py-2 text-xs text-muted-foreground">
                  No high-priority cases were found in your current scope.
                </p>
              )}

              {handoff.watchlist.length > 0 && (
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Watchlist</p>
                  <ul className="mt-1.5 space-y-1">
                    {handoff.watchlist.map((item, index) => (
                      <li key={`watch-${index}`} className="text-xs text-foreground/80">• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="copilot-caption">{handoff.limitations.join(" ")}</p>
            </div>
          )}
        </div>
      )}

      {canGenerateInsight && (
        <div className="copilot-section space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">Copilot insight</p>
              <p className="text-xs text-muted-foreground">Draft text for the selected consultation field.</p>
            </div>
            <select
              value={focus}
              onChange={(event) => setFocus(event.target.value as CopilotNoteFocus)}
              className="h-9 rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground outline-none focus:border-[hsl(var(--copilot-accent))]"
            >
              <option value="assessment">Assessment</option>
              <option value="plan">Plan</option>
              <option value="notes">Notes</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => insightMutation.mutate(focus)}
            disabled={insightMutation.isPending}
            className="copilot-btn-secondary"
          >
            {insightMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />}
            {insightMutation.isPending ? "Reviewing patient record..." : "Generate note insight"}
          </button>

          {insight && (
            <div className="copilot-card">
              <p className="copilot-badge">
                Suggested {insight.focus}
              </p>
              <p className="mt-2 text-sm leading-6 text-foreground">{insight.suggestedText}</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{insight.rationale}</p>
              <div className="mt-2">
                <SourceChips refs={insight.sourceRefs} />
              </div>
              <button
                type="button"
                disabled={!onAddToNote || insightAdded}
                onClick={() => {
                  onAddToNote?.(insight.suggestedText, insight.focus);
                  setInsightAdded(true);
                }}
                className="copilot-btn-primary mt-3"
              >
                {insightAdded ? <Check className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
                {insightAdded ? "Added to note" : "Add to note"}
              </button>
              <p className="copilot-caption mt-2">
                {onAddToNote
                  ? `Adds to the ${insight.focus} field. You can edit it before completing the encounter.`
                  : "Open this copilot from a consultation to add the insight to a note."}
              </p>
              <p className="copilot-caption mt-1">{insight.limitations.join(" ")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
