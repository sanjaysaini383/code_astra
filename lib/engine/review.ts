/**
 * The engine entry point. Pure: no I/O, no network. The model (if any) is called by the API route,
 * which passes its candidates in. Runs identically in the API route, in the browser and in the eval harness.
 */
import { assembleBrief } from "./assemble";
import { codeExtract } from "./codeExtract";
import { applyGates } from "./gates";
import { DECISION_MAP_VERSION, LEXICON_VERSION } from "./knowledge";
import { detectLanguage } from "./language";
import { maskPII, restoreSpan } from "./mask";
import { computeMissing } from "./missing";
import { buildQuestions } from "./questions";
import type { Point, ReviewOptions, ReviewResult } from "./types";

export const ENGINE_VERSION = "0.2.0";

export function makeIdGen(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}

export function review(text: string, options: ReviewOptions = {}, now = new Date()): ReviewResult {
  const t0 = Date.now();
  const projectType = options.projectType ?? "website";
  const language = options.language ?? detectLanguage(text);
  const idGen = makeIdGen("p");

  const { masked, table } = maskPII(text);
  const candidates = [...codeExtract(masked, language, projectType, { now }), ...(options.modelCandidates ?? [])];
  const gated = applyGates(candidates, masked, { language, idGen, now });

  // Translate spans, quotes and values back to the original text. A value that still carries a mask
  // token ("[EMAIL_1]") gets the client's real words back, so no placeholder ever reaches the brief.
  const points: Point[] = gated.points.map((p) => {
    const value = p.value && table.length ? table.reduce((v, e) => v.split(e.token).join(e.original), p.value) : p.value;
    if (!p.span) return value === p.value ? p : { ...p, value };
    const span = restoreSpan(p.span, table);
    return { ...p, span, value, quote: text.slice(span.start, span.end) };
  });
  points.sort((a, b) => (a.span?.start ?? 1e9) - (b.span?.start ?? 1e9));

  const missing = computeMissing(points, projectType, idGen);
  const all = [...points, ...missing];
  const questions = buildQuestions(all, language, makeIdGen("q"));
  const brief = assembleBrief(all, projectType, makeIdGen("c"));

  return {
    points: all,
    brief,
    questions,
    meta: {
      language,
      projectType,
      maskedEntities: table.length,
      mode: options.modelCandidates ? "model" : "code-only",
      model: options.modelCandidates ? options.modelName ?? "model" : null,
      drops: gated.drops,
      downgrades: gated.downgrades,
      gateLog: gated.log,
      ms: Date.now() - t0,
      engineVersion: ENGINE_VERSION,
      lexiconVersion: LEXICON_VERSION,
      decisionMapVersion: DECISION_MAP_VERSION,
    },
  };
}

/**
 * Re-run stages 5 and 6 after the user edits points (relabel, delete, add).
 * Missing is recomputed from the surviving points so the brief and questions stay consistent.
 */
export function recompute(text: string, points: Point[], options: ReviewOptions, previous: ReviewResult): ReviewResult {
  const projectType = options.projectType ?? previous.meta.projectType;
  const language = options.language ?? previous.meta.language;
  const kept = points.filter((p) => p.label !== "missing");
  const idGen = makeIdGen("m");
  const missing = computeMissing(kept, projectType, idGen);
  const all = [...kept, ...missing];
  const questions = buildQuestions(all, language, makeIdGen("q"));
  const brief = assembleBrief(all, projectType, makeIdGen("c"));
  void text;
  return { points: all, brief, questions, meta: { ...previous.meta, projectType, language } };
}

export { maskPII } from "./mask";
export { resolveSpan } from "./span";
export { renderQuestions, FIRST_MESSAGE_CAP } from "./questions";
export { renderBriefMarkdown, TBC } from "./assemble";
export { GROUPS, DECISION_MAP, LEXICON, entriesFor, entryByKey } from "./knowledge";
export { detectLanguage } from "./language";
export type * from "./types";
