/** OpenRouter completions plus the separate Cloudflare Workers AI utility. */

interface CompletionMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface CompletionOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  /** Request timeout in ms. Default 45s. CF Workflow step timeouts have
   * proven not to enforce in practice — this is the user-space fallback. */
  timeoutMs?: number;
  /** Optional override for the chat completions endpoint URL. */
  endpoint?: string;
}

export interface LlmConfig {
  openRouterApiKey?: string;
  llmBaseUrl?: string;
  llmApiKey?: string;
}

export function llmConfigFromEnv(env: {
  OPENROUTER_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
}): LlmConfig {
  return {
    openRouterApiKey: env.OPENROUTER_API_KEY,
    llmBaseUrl: env.LLM_BASE_URL,
    llmApiKey: env.LLM_API_KEY,
  };
}

const DEFAULT_LLM_BASE_URL = "https://openrouter.ai/api/v1";

export function resolveLlmConfig(config: LlmConfig): {
  baseUrl: string;
  chatCompletionsUrl: string;
  apiKey: string;
} {
  const baseUrl = (config.llmBaseUrl || DEFAULT_LLM_BASE_URL).replace(/\/+$/, "");
  const apiKey =
    config.llmBaseUrl && config.llmApiKey
      ? config.llmApiKey
      : (config.openRouterApiKey ?? "");
  return {
    baseUrl,
    chatCompletionsUrl: `${baseUrl}/chat/completions`,
    apiKey,
  };
}

/** Route completions through LLM_BASE_URL when configured, otherwise OpenRouter. */
export async function aiCompletion(
  config: LlmConfig,
  messages: CompletionMessage[],
  options: CompletionOptions = {}
): Promise<string> {
  const { chatCompletionsUrl, apiKey } = resolveLlmConfig(config);
  return openRouterCompletion(apiKey, messages, {
    ...options,
    endpoint: options.endpoint ?? chatCompletionsUrl,
  });
}

// ---------------------------------------------------------------------------
// OpenRouter / OpenAI-compatible router
// ---------------------------------------------------------------------------

const OPENROUTER_ENDPOINT = `${DEFAULT_LLM_BASE_URL}/chat/completions`;
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash";

/**
 * Call the OpenRouter / LLM router chat completions API and return the text
 * content of the first choice.
 */
export async function openRouterCompletion(
  apiKey: string,
  messages: CompletionMessage[],
  options: CompletionOptions = {}
): Promise<string> {
  const {
    model = DEFAULT_OPENROUTER_MODEL,
    maxTokens = 4096,
    temperature = 0.3,
    timeoutMs = 45_000,
    endpoint = OPENROUTER_ENDPOINT,
  } = options;

  if (!apiKey.trim()) throw new Error("OPENROUTER_API_KEY is not configured");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://extractvibe.com",
      "X-Title": "extractvibe",
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    // Provider bodies can echo input content; retain only the status.
    throw new Error(`OpenRouter API error (${response.status})`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: unknown;
  };
  if (data.error) throw new Error("OpenRouter returned an API error");

  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("OpenRouter returned an empty response");
  }

  return content;
}

// ---------------------------------------------------------------------------
// Cloudflare Workers AI (REST API fallback)
// ---------------------------------------------------------------------------

/**
 * Call the Cloudflare Workers AI REST API with a simple prompt.
 * Requires the account ID and API token to be provided (since we don't have
 * an AI binding configured).
 */
export async function cloudflareAI(
  accountId: string,
  apiToken: string,
  prompt: string,
  options: { model?: string; maxTokens?: number } = {}
): Promise<string> {
  const {
    model = "@cf/meta/llama-3.1-8b-instruct",
    maxTokens = 2048,
  } = options;

  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Cloudflare AI error (${response.status}): ${errorText}`
    );
  }

  const data = (await response.json()) as {
    result: { response: string };
  };

  return data.result.response;
}
