/**
 * Provider adapter. The engine never imports this; the API route and the eval harness do.
 * A provider turns (masked text, project type, language) into candidates, or raises.
 */
import type { Candidate, Language, ProjectType } from "../engine/types";
import { parseModelOutput } from "./schema";
import { baselineSystemPrompt, extractionSystemPrompt } from "./prompt";

export interface CompletionRequest {
  system: string;
  user: string;
  jsonSchema: unknown;
  timeoutMs: number;
}

export interface ModelProvider {
  readonly name: string;
  readonly model: string;
  /** Low-level: one JSON completion. */
  complete(req: CompletionRequest): Promise<string>;
}

export interface ExtractResult {
  candidates: Candidate[];
  raw: string;
  error?: string;
  ms: number;
}

export const DEFAULT_TIMEOUT_MS = 20_000;

export interface CallOptions {
  timeoutMs?: number;
  /** Retries after a failed or malformed call. Default 1. */
  retries?: number;
  /** Longest wait honoured before a retry when the server asks for one (rate limit). Default 2 s, so the API route falls back to code-only quickly. */
  maxBackoffMs?: number;
}

export async function extractCandidates(
  provider: ModelProvider,
  masked: string,
  projectType: ProjectType,
  language: Language,
  jsonSchema: unknown,
  opts: CallOptions = {},
): Promise<ExtractResult> {
  return runWithRetry(provider, extractionSystemPrompt(projectType, language), masked, jsonSchema, opts);
}

/** Baseline for the eval harness only: raw text, naive prompt, lenient parse, no gates afterwards. */
export async function baselineCandidates(
  provider: ModelProvider,
  text: string,
  projectType: ProjectType,
  jsonSchema: unknown,
  opts: CallOptions = {},
): Promise<ExtractResult> {
  return runWithRetry(provider, baselineSystemPrompt(projectType), text, jsonSchema, { ...opts, lenient: true });
}

/**
 * How long to wait before retrying. A rate limit (429) waits for the delay the server asked for (Gemini:
 * "Please retry in 32.7s" or RetryInfo); an overloaded model (503, "high demand") waits a short fixed pause,
 * because those spikes clear in seconds and an immediate retry usually hits the same spike. Otherwise 0.
 */
export function retryDelayMs(message: string): number {
  if (/\b503\b|UNAVAILABLE|overloaded|high demand/i.test(message)) return 1500;
  if (!/\b429\b|RESOURCE_EXHAUSTED|rate limit|Too Many Requests/i.test(message)) return 0;
  const m = message.match(/retry in (\d+(?:\.\d+)?)s/i) ?? message.match(/"retryDelay":"(\d+(?:\.\d+)?)s"/);
  return m ? Math.ceil(parseFloat(m[1]) * 1000) + 500 : 5000;
}

async function runWithRetry(
  provider: ModelProvider,
  system: string,
  user: string,
  jsonSchema: unknown,
  opts: CallOptions & { lenient?: boolean },
): Promise<ExtractResult> {
  const t0 = Date.now();
  const retries = opts.retries ?? 1;
  let lastError = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const raw = await provider.complete({ system, user, jsonSchema, timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS });
      const parsed = parseModelOutput(raw, { lenient: opts.lenient });
      if (parsed.error && attempt < retries) {
        lastError = parsed.error;
        continue;
      }
      return { candidates: parsed.candidates, raw, error: parsed.error, ms: Date.now() - t0 };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt < retries) {
        const wait = Math.min(retryDelayMs(lastError), opts.maxBackoffMs ?? 2_000);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  return { candidates: [], raw: "", error: lastError || "Model call failed", ms: Date.now() - t0 };
}

/** Pick a provider from the environment. Returns null for code-only mode. */
export async function getProvider(env: NodeJS.ProcessEnv = process.env): Promise<ModelProvider | null> {
  const choice = (env.MODEL_PROVIDER ?? (env.GEMINI_API_KEY ? "gemini" : env.OPENAI_API_KEY ? "openai" : "none")).toLowerCase();
  if (choice === "gemini" && env.GEMINI_API_KEY) {
    const { GeminiProvider } = await import("./gemini");
    return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL || "gemini-3.5-flash-lite");
  }
  if (choice === "openai" && env.OPENAI_API_KEY) {
    const { OpenAICompatibleProvider } = await import("./openai");
    return new OpenAICompatibleProvider(env.OPENAI_API_KEY, env.OPENAI_BASE_URL || "https://api.openai.com/v1", env.OPENAI_MODEL || "gpt-4o-mini");
  }
  return null;
}
