/**
 * The only thing the model may return: a list of candidate points.
 * Every candidate still has to pass Gate 1 (quote exists), Gate 2 (value is specific) and Gate 3 (the sentence
 * reads as a commitment) in the engine.
 */
import { z } from "zod";
import { DECISION_MAP } from "../engine/knowledge";
import type { Candidate } from "../engine/types";

export const ModelPointSchema = z.object({
  key: z.string().min(1).max(40),
  title: z.string().min(1).max(80),
  value: z.string().max(200).nullable().optional(),
  quote: z.string().min(1).max(400),
  label: z.enum(["confirmed", "unclear"]),
  reason: z.string().max(200).optional(),
  exclusion: z.boolean().optional(),
});

export const ModelOutputSchema = z.object({
  points: z.array(ModelPointSchema).max(60),
});

export type ModelOutput = z.infer<typeof ModelOutputSchema>;

/**
 * Lenient shape for the eval baseline only. The naive prompt is taken "as-is", so an empty quote or an
 * over-long paraphrase must be kept (and counted as a hallucination), not rejected as a schema error.
 */
const BaselinePointSchema = z.object({
  key: z.string().max(80),
  title: z.string().max(200),
  value: z.string().max(2000).nullable().optional(),
  quote: z.string().max(2000).nullable().optional(),
  label: z.enum(["confirmed", "unclear"]),
  reason: z.string().max(1000).optional(),
  exclusion: z.boolean().optional(),
});
const BaselineOutputSchema = z.object({ points: z.array(BaselinePointSchema).max(200) });

/** JSON Schema handed to the providers so the model is forced into this shape. */
export const MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string", enum: DECISION_MAP.map((e) => e.key) },
          title: { type: "string" },
          value: { type: "string" },
          quote: { type: "string" },
          label: { type: "string", enum: ["confirmed", "unclear"] },
          reason: { type: "string" },
          exclusion: { type: "boolean" },
        },
        required: ["key", "title", "quote", "label"],
      },
    },
  },
  required: ["points"],
} as const;

const KNOWN_KEYS = new Set(DECISION_MAP.map((e) => e.key));

/** Parse raw model text into candidates. Unknown keys are kept with key = null so nothing is silently invented. */
export function parseModelOutput(raw: string, opts: { lenient?: boolean } = {}): { candidates: Candidate[]; error?: string } {
  let json: unknown;
  try {
    json = JSON.parse(stripFences(raw));
  } catch {
    return { candidates: [], error: "Model returned invalid JSON" };
  }
  const parsed = (opts.lenient ? BaselineOutputSchema : ModelOutputSchema).safeParse(json);
  if (!parsed.success) return { candidates: [], error: `Model output did not match the schema: ${parsed.error.issues[0]?.message ?? "unknown"}` };
  const points = parsed.data.points as z.infer<typeof BaselinePointSchema>[];
  const candidates: Candidate[] = points.map((p) => ({
    key: KNOWN_KEYS.has(p.key) ? p.key : null,
    title: (p.title || p.key || "?").trim(),
    value: (p.value ?? p.quote ?? "").trim(),
    quote: (p.quote ?? "").trim(),
    label: p.label,
    reason: p.reason?.trim(),
    exclusion: p.exclusion ?? false,
    meta: p.exclusion ? { exclusion: true } : undefined,
    source: "model",
  }));
  return { candidates };
}

function stripFences(s: string): string {
  return s
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
}
