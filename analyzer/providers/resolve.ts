import { setTimeout as sleep } from "node:timers/promises";
import {
  analysisSchema,
  type Analysis,
  type Evidence,
} from "../schemas/analysis";
import { offline } from "../classifiers/rules";
import { instruction } from "../prompts/diagnosis";
import { sanitize } from "../redaction/sanitize";

export type Provider = "offline" | "openai" | "ollama";
export type Diagnosis = {
  provider: Provider;
  analysis: Analysis;
  fallback?: string;
};
type Settings = {
  provider?: string;
  apiKey?: string;
  openaiModel?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  timeoutMs?: number;
};
type Transport = typeof fetch;
class ProviderError extends Error {
  constructor(
    readonly reason: string,
    readonly retryDelay?: number,
  ) {
    super(reason);
  }
}
export function settings(): Settings {
  return {
    provider: process.env.AI_PROVIDER || "offline",
    apiKey: process.env.OPENAI_API_KEY,
    openaiModel: process.env.OPENAI_MODEL,
    ollamaUrl: process.env.OLLAMA_BASE_URL,
    ollamaModel: process.env.OLLAMA_MODEL,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS),
  };
}
export async function diagnose(
  evidence: Evidence,
  config = settings(),
  transport: Transport = fetch,
  flake = false,
): Promise<Diagnosis> {
  const local: Diagnosis = {
    provider: "offline",
    analysis: offline(evidence, flake),
  };
  if (!config.provider || config.provider === "offline") return local;
  const provider = config.provider;
  if (provider !== "openai" && provider !== "ollama")
    return { ...local, fallback: "Unsupported provider" };
  const model = provider === "openai" ? config.openaiModel : config.ollamaModel;
  if (provider === "openai" && !config.apiKey)
    return { ...local, fallback: "Missing OpenAI API key" };
  if (!model) return { ...local, fallback: "Missing provider model" };
  const timeoutMs = Math.min(120000, Math.max(1, config.timeoutMs || 30000));
  const url =
    provider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : (config.ollamaUrl || "http://127.0.0.1:11434").replace(/\/$/, "") +
        "/api/chat";
  const schema = analysisSchema.toJSONSchema();
  delete schema.$schema;
  const { error, stack, console, network } = evidence;
  const messages = [
    { role: "system", content: instruction },
    {
      role: "user",
      content: JSON.stringify({
        error: sanitize(error),
        stack: sanitize(stack),
        console: console.map((line) => sanitize(line, 500)),
        network: network.map((event) => ({
          ...event,
          target: sanitize(event.target),
        })),
        deterministicCategory: local.analysis.category,
      }),
    },
  ];
  const body =
    provider === "openai"
      ? {
          model,
          messages,
          response_format: {
            type: "json_schema",
            json_schema: { name: "failure_analysis", strict: true, schema },
          },
        }
      : { model, messages, stream: false, format: schema };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await transport(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(provider === "openai"
            ? { Authorization: "Bearer " + config.apiKey }
            : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      if (!response.ok) {
        const retryAfter = response.headers.get("retry-after");
        const seconds = Number(retryAfter);
        const delay =
          retryAfter && Number.isFinite(seconds)
            ? seconds * 1000
            : retryAfter
              ? Date.parse(retryAfter) - Date.now()
              : 250 * (attempt + 1);
        const retryable = response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        throw new ProviderError(
          "Provider HTTP " + response.status,
          retryable && delay <= 2000 ? Math.max(0, delay) : undefined,
        );
      }
      const data = await response.json();
      const content =
        provider === "openai"
          ? data?.choices?.[0]?.message?.content
          : data?.message?.content;
      const validated = analysisSchema.parse(JSON.parse(content));
      const analysis = {
        ...validated,
        rootCause: sanitize(validated.rootCause),
        supportingEvidence: validated.supportingEvidence.map((line) =>
          sanitize(line),
        ),
        steps: validated.steps.map((line) => sanitize(line)),
        missingEvidence: validated.missingEvidence.map((line) =>
          sanitize(line),
        ),
        codeChange: validated.codeChange
          ? sanitize(validated.codeChange)
          : null,
      };
      return { provider, analysis };
    } catch (error) {
      const issue =
        error instanceof ProviderError
          ? error
          : error instanceof Error &&
              ["TimeoutError", "AbortError"].includes(error.name)
            ? new ProviderError("Provider request timed out", 100)
            : error instanceof TypeError
              ? new ProviderError("Provider unavailable", 100)
              : new ProviderError("Malformed provider response");
      if (attempt === 2 || issue.retryDelay === undefined)
        return { ...local, fallback: issue.reason };
      await sleep(issue.retryDelay);
    }
  }
  return local;
}
