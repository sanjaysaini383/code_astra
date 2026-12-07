/**
 * Evaluation harness: runs the 40-request set through
 *   1. the engine in code-only mode (always),
 *   2. the engine with model candidates (when a key is configured),
 *   3. a naive one-shot baseline prompt, raw model output taken as-is (when a key is configured),
 * and writes eval/results.json for the Trust page.
 *
 *   npx tsx scripts/eval.ts            # all conditions the environment allows
 *   npx tsx scripts/eval.ts --code-only
 *   npx tsx scripts/eval.ts --limit 5
 *   npx tsx scripts/eval.ts --set eval/heldout.json --out eval/results-heldout.json
 */
import fs from "node:fs";
import path from "node:path";
import { ENGINE_VERSION, maskPII, review } from "../lib/engine/review";
import type { Candidate, Language, ProjectType, ReviewResult } from "../lib/engine/types";
import { baselineCandidates, extractCandidates, getProvider, MODEL_OUTPUT_JSON_SCHEMA, type ModelProvider } from "../lib/model";

interface GoldPoint {
  key: string;
  value?: string;
  quote: string;
}
interface Item {
  id: string;
  language: Language;
  projectType: ProjectType;
  style: "sparse" | "rich" | "messy";
  text: string;
  gold: { confirmed: GoldPoint[]; unclear: GoldPoint[]; excluded: GoldPoint[] };
}
interface OutPoint {
  key: string | null;
  label: "confirmed" | "unclear" | "missing";
  quote: string | null;
  exclusion?: boolean;
}

export interface Metrics {
  items: number;
  confirmedOutput: number;
  inventedFacts: number;
  inventedFactRate: number;
  quotedPoints: number;
  badQuotes: number;
  quoteHallucinationRate: number;
  goldConfirmed: number;
  recalledConfirmed: number;
  deliverableRecall: number;
  goldLabelled: number;
  correctLabels: number;
  labelAccuracy: number;
  goldExcluded: number;
  recalledExcluded: number;
  excludedRecall: number;
  avgMs: number;
}

const NOW = new Date("2026-12-06T00:00:00Z");
const ROOT = path.resolve(__dirname, "..");

function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

function score(items: Item[], outputs: Map<string, { points: OutPoint[]; ms: number }>): Metrics {
  const m: Metrics = {
    items: items.length,
    confirmedOutput: 0,
    inventedFacts: 0,
    inventedFactRate: 0,
    quotedPoints: 0,
    badQuotes: 0,
    quoteHallucinationRate: 0,
    goldConfirmed: 0,
    recalledConfirmed: 0,
    deliverableRecall: 0,
    goldLabelled: 0,
    correctLabels: 0,
    labelAccuracy: 0,
    goldExcluded: 0,
    recalledExcluded: 0,
    excludedRecall: 0,
    avgMs: 0,
  };
  let ms = 0;
  for (const it of items) {
    const out = outputs.get(it.id);
    if (!out) continue;
    ms += out.ms;
    const goldConfirmedKeys = new Set(it.gold.confirmed.map((g) => g.key));
    const goldUnclearKeys = new Set(it.gold.unclear.map((g) => g.key));
    const goldExcludedKeys = new Set(it.gold.excluded.map((g) => g.key));
    const outConfirmed = out.points.filter((p) => p.label === "confirmed" && !p.exclusion);
    const outExcluded = out.points.filter((p) => p.label === "confirmed" && p.exclusion);
    const outConfirmedKeys = new Set(outConfirmed.map((p) => p.key));
    const outUnclearKeys = new Set(out.points.filter((p) => p.label === "unclear").map((p) => p.key));

    // Invented facts: a Confirmed output point whose decision the client never settled.
    for (const p of outConfirmed) {
      m.confirmedOutput++;
      if (!p.key || !goldConfirmedKeys.has(p.key)) m.inventedFacts++;
    }
    // Quote hallucination: a quote that is not in the request.
    for (const p of out.points) {
      if (p.label === "missing") continue;
      m.quotedPoints++;
      if (!p.quote || !it.text.includes(p.quote)) m.badQuotes++;
    }
    // Recall of what the client did settle.
    for (const k of goldConfirmedKeys) {
      m.goldConfirmed++;
      if (outConfirmedKeys.has(k)) m.recalledConfirmed++;
    }
    // Label accuracy over everything the client mentioned.
    for (const k of goldConfirmedKeys) {
      m.goldLabelled++;
      if (outConfirmedKeys.has(k)) m.correctLabels++;
    }
    for (const k of goldUnclearKeys) {
      if (goldConfirmedKeys.has(k)) continue;
      m.goldLabelled++;
      if (outUnclearKeys.has(k) && !outConfirmedKeys.has(k)) m.correctLabels++;
    }
    for (const k of goldExcludedKeys) {
      m.goldExcluded++;
      if (outExcluded.some((p) => p.key === k)) m.recalledExcluded++;
    }
  }
  m.inventedFactRate = m.confirmedOutput ? m.inventedFacts / m.confirmedOutput : 0;
  m.quoteHallucinationRate = m.quotedPoints ? m.badQuotes / m.quotedPoints : 0;
  m.deliverableRecall = m.goldConfirmed ? m.recalledConfirmed / m.goldConfirmed : 0;
  m.labelAccuracy = m.goldLabelled ? m.correctLabels / m.goldLabelled : 0;
  m.excludedRecall = m.goldExcluded ? m.recalledExcluded / m.goldExcluded : 0;
  m.avgMs = outputs.size ? Math.round(ms / outputs.size) : 0;
  return m;
}

function toOut(r: ReviewResult): OutPoint[] {
  return r.points.map((p) => ({ key: p.key, label: p.label, quote: p.quote, exclusion: !!p.meta?.exclusion }));
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const codeOnly = args.includes("--code-only");
  const limitIdx = args.indexOf("--limit");
  const limit = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : Infinity;
  const arg = (flag: string, fallback: string) => (args.indexOf(flag) >= 0 ? args[args.indexOf(flag) + 1] : fallback);
  const setPath = path.resolve(ROOT, arg("--set", "eval/set.json"));
  const outPath = path.resolve(ROOT, arg("--out", "eval/results.json"));
  const set = JSON.parse(fs.readFileSync(setPath, "utf8")) as { version: string; items: Item[] };
  const items = set.items.slice(0, limit);
  const provider: ModelProvider | null = codeOnly ? null : await getProvider();

  const conditions: Record<
    string,
    { label: string; metrics: Metrics; perItem: Record<string, { confirmed: number; unclear: number; missing: number; invented: number; badQuotes: number }>; modelErrors: number }
  > = {};

  const record = (name: string, label: string, outputs: Map<string, { points: OutPoint[]; ms: number }>, modelErrors = 0) => {
    const perItem: Record<string, { confirmed: number; unclear: number; missing: number; invented: number; badQuotes: number }> = {};
    for (const it of items) {
      const o = outputs.get(it.id);
      if (!o) continue;
      const goldC = new Set(it.gold.confirmed.map((g) => g.key));
      perItem[it.id] = {
        confirmed: o.points.filter((p) => p.label === "confirmed").length,
        unclear: o.points.filter((p) => p.label === "unclear").length,
        missing: o.points.filter((p) => p.label === "missing").length,
        invented: o.points.filter((p) => p.label === "confirmed" && !p.exclusion && (!p.key || !goldC.has(p.key))).length,
        badQuotes: o.points.filter((p) => p.label !== "missing" && (!p.quote || !it.text.includes(p.quote))).length,
      };
    }
    conditions[name] = { label, metrics: score(items, outputs), perItem, modelErrors };
  };

  // 1. code-only
  {
    const outputs = new Map<string, { points: OutPoint[]; ms: number }>();
    for (const it of items) {
      const t0 = Date.now();
      const r = review(it.text, { projectType: it.projectType, language: it.language }, NOW);
      outputs.set(it.id, { points: toOut(r), ms: Date.now() - t0 });
    }
    record("codeOnly", "Engine, code-only (no model)", outputs);
    console.log("code-only done");
  }

  if (provider) {
    console.log(`model: ${provider.name}/${provider.model}`);
    // 2. engine + model
    const em = await runModelCondition("engine+model", items, async (it) => {
      const { masked } = maskPII(it.text);
      const res = await extractCandidates(provider, masked, it.projectType, it.language, MODEL_OUTPUT_JSON_SCHEMA, MODEL_OPTS);
      const r = review(it.text, { projectType: it.projectType, language: it.language, modelCandidates: res.candidates, modelName: provider.model }, NOW);
      return { points: toOut(r), error: res.error };
    });
    record("engineModel", `Engine with ${provider.model} candidates`, em.outputs, em.errors);

    // 3. baseline: raw model output, no masking, no gates
    const base = await runModelCondition("baseline", items, async (it) => {
      const res = await baselineCandidates(provider, it.text, it.projectType, MODEL_OUTPUT_JSON_SCHEMA, MODEL_OPTS);
      const points: OutPoint[] = res.candidates.map((c: Candidate) => ({ key: c.key, label: c.label, quote: c.quote, exclusion: !!c.exclusion }));
      return { points, error: res.error };
    });
    record("baseline", `One-shot ${provider.model} prompt, raw output`, base.outputs, base.errors);
  }

  const results = {
    version: 1,
    runAt: new Date().toISOString(),
    engineVersion: ENGINE_VERSION,
    setVersion: set.version,
    setFile: path.relative(ROOT, setPath).split(path.sep).join("/"),
    model: provider ? `${provider.name}/${provider.model}` : null,
    set: {
      items: items.length,
      byLanguage: countBy(items, (i) => i.language),
      byProjectType: countBy(items, (i) => i.projectType),
      byStyle: countBy(items, (i) => i.style),
      goldPoints: items.reduce((n, i) => n + i.gold.confirmed.length + i.gold.unclear.length + i.gold.excluded.length, 0),
    },
    conditions,
  };
  // Keep previous model results if this run had no key.
  if (!provider && fs.existsSync(outPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outPath, "utf8"));
      if (prev.conditions?.engineModel) results.conditions.engineModel = prev.conditions.engineModel;
      if (prev.conditions?.baseline) results.conditions.baseline = prev.conditions.baseline;
      if (prev.model) (results as { model: string | null }).model = prev.model;
    } catch {
      /* ignore */
    }
  }
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2) + "\n");
  for (const [name, c] of Object.entries(results.conditions)) {
    const m = c.metrics;
    console.log(
      `${name.padEnd(12)} invented ${(m.inventedFactRate * 100).toFixed(1)}%  badQuotes ${(m.quoteHallucinationRate * 100).toFixed(1)}%  recall ${(m.deliverableRecall * 100).toFixed(1)}%  labelAcc ${(m.labelAccuracy * 100).toFixed(1)}%  exclRecall ${(m.excludedRecall * 100).toFixed(1)}%  avg ${m.avgMs}ms`,
    );
  }
  console.log(`wrote ${outPath}`);
}

/** Honour the server's retry delay (free tier: 15 requests per minute) instead of failing fast like the API route. */
const MODEL_OPTS = { retries: 2, maxBackoffMs: 65_000 };

/**
 * Run one model condition over the set, one request at a time. Items whose model call still failed after
 * the provider's own retries are run once more after a minute, so a transient rate limit does not leave a
 * code-only result in a model column. The number of items that failed both times is reported.
 */
async function runModelCondition(
  name: string,
  items: Item[],
  one: (it: Item) => Promise<{ points: OutPoint[]; error?: string }>,
): Promise<{ outputs: Map<string, { points: OutPoint[]; ms: number }>; errors: number }> {
  const outputs = new Map<string, { points: OutPoint[]; ms: number }>();
  const failed: Item[] = [];
  let i = 0;
  for (const it of items) {
    const t0 = Date.now();
    const r = await one(it);
    outputs.set(it.id, { points: r.points, ms: Date.now() - t0 });
    if (r.error) failed.push(it);
    process.stdout.write(`${name} ${++i}/${items.length} ${it.id}${r.error ? ` (model error: ${r.error.slice(0, 140)})` : ""}\n`);
    await pause();
  }
  let errors = 0;
  if (failed.length) {
    console.log(`${name}: retrying ${failed.length} failed item(s) after a 60 s wait`);
    await pause(60_000);
    for (const it of failed) {
      const t0 = Date.now();
      const r = await one(it);
      if (r.error) errors++;
      else outputs.set(it.id, { points: r.points, ms: Date.now() - t0 });
      process.stdout.write(`${name} retry ${it.id}${r.error ? ` (model error: ${r.error.slice(0, 140)})` : " ok"}\n`);
      await pause();
    }
  }
  return { outputs, errors };
}

/** Keep well inside free-tier rate limits between model calls (15 per minute on Gemini's free tier). */
function pause(ms = Number(process.env.EVAL_PAUSE_MS) || 3000): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function countBy<T>(arr: T[], f: (x: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of arr) out[f(x)] = (out[f(x)] ?? 0) + 1;
  return out;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
