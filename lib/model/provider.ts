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

export async function extractCandidates(
  provider: ModelProvider,
  masked: string,
  projectType: ProjectType,
  language: Language,
  jsonSchema: unknown,
  opts: { timeoutMs?: number; retries?: number } = {},
): Promise<ExtractResult> {
  return runWithRetry(provider, extractionSystemPrompt(projectType, language), masked, jsonSchema, opts);
}

/** Baseline for the eval harness only: raw text, naive prompt, no gates afterwards. */
export async function baselineCandidates(
  provider: ModelProvider,
  text: string,
  projectType: ProjectType,
  jsonSchema: unknown,
  opts: { timeoutMs?: number; retries?: number } = {},
): Promise<ExtractResult> {
  return runWithRetry(provider, baselineSystemPrompt(projectType), text, jsonSchema, opts);
}

async function runWithRetry(
  provider: ModelProvider,
  system: string,
  user: string,
  jsonSchema: unknown,
  opts: { timeoutMs?: number; retries?: number },
): Promise<ExtractResult> {
  const t0 = Date.now();
  const retries = opts.retries ?? 1;
  let lastError = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const raw = await provider.complete({ system, user, jsonSchema, timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS });
      const parsed = parseModelOutput(raw);
      if (parsed.error && attempt < retries) {
        lastError = parsed.error;
        continue;
      }
      return { candidates: parsed.candidates, raw, error: parsed.error, ms: Date.now() - t0 };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  return { candidates: [], raw: "", error: lastError || "Model call failed", ms: Date.now() - t0 };
}

/** Pick a provider from the environment. Returns null for code-only mode. */
export async function getProvider(env: NodeJS.ProcessEnv = process.env): Promise<ModelProvider | null> {
  const choice = (env.MODEL_PROVIDER ?? (env.GEMINI_API_KEY ? "gemini" : env.OPENAI_API_KEY ? "openai" : "none")).toLowerCase();
  if (choice === "gemini" && env.GEMINI_API_KEY) {
    const { GeminiProvider } = await import("./gemini");
    return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL || "gemini-2.5-flash");
  }
  if (choice === "openai" && env.OPENAI_API_KEY) {
    const { OpenAICompatibleProvider } = await import("./openai");
    return new OpenAICompatibleProvider(env.OPENAI_API_KEY, env.OPENAI_BASE_URL || "https://api.openai.com/v1", env.OPENAI_MODEL || "gpt-4o-mini");
  }
  return null;
}
