import "server-only";
import OpenAI from "openai";
import { z } from "zod";

export class CopilotConfigurationError extends Error {}
export class CopilotModelError extends Error {}
export class CopilotAllProvidersFailedError extends CopilotModelError {}

export type CopilotProviderName =
  | "openai"
  | "neon"
  | "nvidia"
  | "openrouter"
  | "groq"
  | "gemini";

type CopilotProviderSpec = {
  name: CopilotProviderName;
  apiKeyEnv: string;
  modelEnv: string;
  defaultModel: string;
  baseURL?: string;
  baseURLEnv?: string;
  tokenParam: "max_completion_tokens" | "max_tokens";
  defaultHeaders?: Record<string, string>;
  /** Gemini's OpenAI-compatible endpoint ignores this field, so rely on the prompt. */
  jsonObjectResponseFormat: boolean;
};

const PROVIDER_TIMEOUT_MS = 8_000;
const PROVIDER_TOTAL_BUDGET_MS = 45_000;

/**
 * Fixed fallback order. A provider is only accepted when it returns parseable
 * JSON that matches the caller's schema. Keys are read lazily from the server
 * environment on every request; nothing here is exposed to the browser.
 */
const COPILOT_PROVIDERS: CopilotProviderSpec[] = [
  {
    name: "openai",
    apiKeyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: "gpt-4o-mini",
    tokenParam: "max_completion_tokens",
    jsonObjectResponseFormat: true,
  },
  {
    name: "nvidia",
    apiKeyEnv: "NVIDIA_API_KEY",
    modelEnv: "NVIDIA_MODEL",
    defaultModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
    baseURL: "https://integrate.api.nvidia.com/v1",
    tokenParam: "max_tokens",
    jsonObjectResponseFormat: false,
  },
  {
    name: "openrouter",
    apiKeyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    defaultModel: "openai/gpt-4o-mini",
    baseURL: "https://openrouter.ai/api/v1",
    tokenParam: "max_tokens",
    defaultHeaders: { "X-Title": "Joan Copilot" },
    jsonObjectResponseFormat: true,
  },
  {
    name: "groq",
    apiKeyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    defaultModel: "openai/gpt-oss-20b",
    baseURL: "https://api.groq.com/openai/v1",
    tokenParam: "max_tokens",
    jsonObjectResponseFormat: true,
  },
  {
    name: "gemini",
    apiKeyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL",
    defaultModel: "gemini-2.5-flash",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    tokenParam: "max_tokens",
    jsonObjectResponseFormat: false,
  },
  {
    name: "neon",
    apiKeyEnv: "NEON_AI_GATEWAY_TOKEN",
    modelEnv: "NEON_AI_GATEWAY_MODEL",
    defaultModel: "gpt-5-mini",
    baseURLEnv: "NEON_AI_GATEWAY_BASE_URL",
    tokenParam: "max_tokens",
    jsonObjectResponseFormat: true,
  },
];

function configuredCopilotProviders(): CopilotProviderSpec[] {
  return COPILOT_PROVIDERS.filter((provider) => Boolean(process.env[provider.apiKeyEnv]));
}

function normalizeGatewayBaseURL(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

let neonGatewayBaseURLCache: string | undefined;
let neonGatewayBaseURLResolution: Promise<string | undefined> | undefined;

async function fetchNeonApiJson<T>(path: string): Promise<T> {
  const apiKey = process.env.NEON_API_KEY;
  if (!apiKey) throw new Error("NEON_API_KEY is not configured");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const response = await fetch(`https://console.neon.tech/api/v2${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Neon API returned ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Neon AI Gateway is branch-bound. Prefer an explicit base URL, then derive it
 * from the project's default branch so no environment-specific host is baked
 * into the application. Nothing here logs API keys, tokens, or response bodies.
 */
async function resolveNeonGatewayBaseURL(): Promise<string | undefined> {
  if (neonGatewayBaseURLCache) return neonGatewayBaseURLCache;
  if (neonGatewayBaseURLResolution) return neonGatewayBaseURLResolution;

  neonGatewayBaseURLResolution = (async () => {
    const configured =
      process.env.NEON_AI_GATEWAY_BASE_URL || process.env.NEON_AI_GATEWAY_BRANCH_HOST;
    if (configured) {
      neonGatewayBaseURLCache = normalizeGatewayBaseURL(configured);
      return neonGatewayBaseURLCache;
    }

    const projectId = process.env.NEON_PROJECT_ID;
    if (!projectId || !process.env.NEON_API_KEY) return undefined;

    const encodedProjectId = encodeURIComponent(projectId);
    const branches = await fetchNeonApiJson<{
      branches: Array<{
        id: string;
        slug?: string;
        primary?: boolean;
        default?: boolean;
      }>;
    }>(`/projects/${encodedProjectId}/branches`);

    const branch =
      branches.branches.find((candidate) => candidate.default && candidate.primary) ||
      branches.branches.find((candidate) => candidate.primary) ||
      branches.branches[0];
    if (!branch) return undefined;

    const endpoints = await fetchNeonApiJson<{
      endpoints: Array<{ proxy_host?: string; type?: string }>;
    }>(
      `/projects/${encodedProjectId}/branches/${encodeURIComponent(branch.id)}/endpoints`
    );
    const endpoint =
      endpoints.endpoints.find(
        (candidate) => candidate.type === "read_write" && candidate.proxy_host
      ) || endpoints.endpoints.find((candidate) => candidate.proxy_host);
    if (!endpoint?.proxy_host) return undefined;

    const branchSlug = branch.slug || branch.id;
    neonGatewayBaseURLCache = normalizeGatewayBaseURL(
      `https://${branchSlug}-api.ai.${endpoint.proxy_host}`
    );
    return neonGatewayBaseURLCache;
  })().finally(() => {
    neonGatewayBaseURLResolution = undefined;
  });

  return neonGatewayBaseURLResolution;
}

async function resolveProviderBaseURL(spec: CopilotProviderSpec): Promise<string | undefined> {
  if (spec.name === "neon") return resolveNeonGatewayBaseURL();
  if (spec.baseURL) return spec.baseURL;
  if (spec.baseURLEnv) return process.env[spec.baseURLEnv] || undefined;
  return undefined;
}

function cleanJson(content: string): string {
  return content
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function parseJsonContent(content: string): unknown {
  const cleaned = cleanJson(content);
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
      } catch {
        // Fall through to the caller's invalid-JSON error.
      }
    }
    throw new Error("Invalid JSON response");
  }
}

async function callCopilotProvider(
  spec: CopilotProviderSpec,
  system: string,
  user: string,
  timeoutMs: number
): Promise<unknown> {
  const apiKey = process.env[spec.apiKeyEnv];
  if (!apiKey) {
    throw new CopilotConfigurationError(`${spec.apiKeyEnv} is not configured`);
  }

  const baseURL = await resolveProviderBaseURL(spec);
  if (spec.baseURLEnv && !baseURL) {
    throw new CopilotConfigurationError(`${spec.baseURLEnv} is not configured`);
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
    defaultHeaders: spec.defaultHeaders,
    timeout: timeoutMs,
    // Falling through to the next provider is the retry.
    maxRetries: 0,
  });

  const requestBody: Record<string, unknown> = {
    model: process.env[spec.modelEnv] || spec.defaultModel,
    [spec.tokenParam]: 1600,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  if (spec.jsonObjectResponseFormat) {
    requestBody.response_format = { type: "json_object" };
  }

  const completion = await client.chat.completions.create(requestBody as any);

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new CopilotModelError(`Empty response from ${spec.name}`);
  }

  try {
    return parseJsonContent(raw);
  } catch {
    throw new CopilotModelError(`Invalid JSON from ${spec.name}`);
  }
}

export async function requestJsonWithFallback<T>(
  system: string,
  user: string,
  schema: z.ZodType<T>
): Promise<{ data: T; provider: CopilotProviderName }> {
  const providers = configuredCopilotProviders();
  if (providers.length === 0) {
    throw new CopilotConfigurationError(
      "No Copilot provider is configured. Set OPENAI_API_KEY, NEON_AI_GATEWAY_TOKEN, NVIDIA_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, or GEMINI_API_KEY on the server."
    );
  }

  const startedAt = Date.now();
  const failures: Array<{ provider: CopilotProviderName; model: string; message: string }> = [];

  for (const provider of providers) {
    const remaining = PROVIDER_TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remaining <= 0) break;

    try {
      const raw = await callCopilotProvider(
        provider,
        system,
        user,
        Math.min(PROVIDER_TIMEOUT_MS, remaining)
      );
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        throw new CopilotModelError(`Unexpected response shape from ${provider.name}`);
      }
      return { data: parsed.data, provider: provider.name };
    } catch (error) {
      // Keep provider name and a short error string only. Never log prompts,
      // keys, headers, or model output here.
      const model = process.env[provider.modelEnv] || provider.defaultModel;
      const message = error instanceof Error ? error.message.slice(0, 240) : "Unknown provider error";
      console.warn("[copilot] provider failed", { provider: provider.name, model, message });
      failures.push({ provider: provider.name, model, message });
    }
  }

  console.warn("[copilot] all configured providers failed", failures);
  throw new CopilotAllProvidersFailedError("All configured Copilot providers failed");
}
