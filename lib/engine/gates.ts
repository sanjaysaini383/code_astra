/**
 * Stage 4: the three code gates.
 * Gate 1: the quote must resolve to a span in the text; otherwise the candidate is dropped and counted.
 * Gate 2: a Confirmed label must be backed by a specific value; otherwise it is downgraded to Unclear.
 * Gate 3: the sentence must read as a commitment; a question, a condition, a retraction, an unsure client or
 *         someone else's site downgrades a specific value to Unclear (see commitment.ts).
 * Also merges duplicate candidates that cover the same decision and the same words.
 */
import { commitmentProblem } from "./commitment";
import { isOnlyVague } from "./lexicon";
import { entryByKey } from "./knowledge";
import { findNegations, moneyIsSpecific, parseDates, parseMoney } from "./parse";
import { resolveSpan } from "./span";
import type { Candidate, GateLogEntry, Language, Point, Span } from "./types";

export interface GateOptions {
  language: Language;
  threshold?: number;
  now?: Date;
  idGen: () => string;
}

export interface GateResult {
  points: Point[]; // spans are in the coordinates of `text` (masked)
  log: GateLogEntry[];
  drops: number;
  downgrades: number;
}

const SPECIFIC_NOUNS =
  /\b(?:tally|upi|paytm|phonepe|stripe|gmail|email|sheets?|crm|privacy|terms|refund|responsive|mobile|iphone|scripts?|articles?|captions?|palette|fonts?|packaging|labels?|letterheads?|cards?|admin|teacher|student|customer|retailer|member|parent|staff|guest|trainer|vendor|support|maintenance|milestones?|monthly|training|builder|left to|home|about|contact|services?|menu|gallery|blog|shop|store|pricing|faq|portfolio|team|booking|login|cart|checkout|form|whatsapp|map|razorpay|wordpress|shopify|wix|webflow|react|next\.?js|flutter|android|ios|html|pdf|seo|instagram|facebook|youtube|photos?|images?|logo|text|content|copy|menu|domain|hosting|advance|milestone|revision|rupees?|inr|usd|yes|no|haan|nahi|english|hindi|marathi|tamil|bengali|gujarati|kannada|telugu)\b/i;

function hasSpecificValue(value: string, quote: string, language: Language, key?: string | null, source?: string): { ok: boolean; reason: string } {
  const v = `${value} ${quote}`;
  if (isOnlyVague(value, language)) return { ok: false, reason: `"${value}" is a vague term, not a value` };
  if (key === "business" && source === "lexicon") return { ok: true, reason: "Names a kind of business" };
  if (key === "design_refs" && source === "lexicon") return { ok: true, reason: "Names a reference site or brand" };
  const url = /\b[a-z0-9-]+\.(?:com|in|org|net|io|ai|co|app|xyz|shop|store)\b/i.test(v);
  const properNoun = /(?:^|[^.!?\n]\s)[A-Z][a-z]{2,}/.test(quote.trim().replace(/^[A-Z]/, "x"));
  if (key === "design_refs") {
    // A design direction is Confirmed only when it names something: a site, a brand, a place. "Professional,
    // no flashiness" is a taste, and a taste is a question, however many words it has.
    return url || properNoun ? { ok: true, reason: url ? "Contains a URL" : "Names a reference" } : { ok: false, reason: "A design direction without a named reference" };
  }
  if (/\d/.test(v)) return { ok: true, reason: "Contains a number or date" };
  if (url) return { ok: true, reason: "Contains a URL" };
  if (/,|\band\b|\baur\b|&|\+|\//.test(value) && value.split(/,|\band\b|\baur\b|&|\+|\//).filter((s) => s.trim()).length >= 2) return { ok: true, reason: "A named list" };
  if (SPECIFIC_NOUNS.test(v)) return { ok: true, reason: "Names a specific item" };
  // a proper noun not at sentence start (e.g. "Pune", "Blue Tokai")
  if (properNoun) return { ok: true, reason: "Names a specific person, place or company" };
  if (/\b(?:yes|no|haan|nahi|not needed|excluded|will|won't|we'll|i'll|hum|main|myself|ourselves|yourself|khud|maintains?|manages?|edits?|updates?)\b/i.test(v)) return { ok: true, reason: "An explicit statement" };
  return { ok: false, reason: "No specific value (number, date, name, list, URL or yes/no) in the quote" };
}

export function applyGates(candidates: Candidate[], text: string, opts: GateOptions): GateResult {
  const log: GateLogEntry[] = [];
  const points: Point[] = [];
  let drops = 0;
  let downgrades = 0;
  const threshold = opts.threshold ?? 0.85;

  for (const c of candidates) {
    const name = `${c.key ?? "?"}: ${c.title}`;
    // Gate 1
    const resolved = resolveSpan(c.quote, text, threshold);
    if (!resolved) {
      drops++;
      log.push({ candidate: name, outcome: "dropped", reason: `Gate 1: quote not found in the request ("${c.quote.slice(0, 60)}")` });
      continue;
    }
    const span = resolved.span;
    const quote = text.slice(span.start, span.end);
    let label: Point["label"] = c.label;
    let reason = c.reason ?? "";
    let meta = c.meta;
    const entry = entryByKey(c.key);

    // Gate 2
    if (label === "confirmed") {
      if (c.exclusion) {
        const neg = findNegations(quote);
        if (!neg.length && !/\b(?:no|not|without|nahi|mat|don'?t|skip|exclude|never)\b/i.test(quote)) {
          label = "unclear";
          downgrades++;
          reason = "Proposed as an exclusion, but the quote contains no negation";
          log.push({ candidate: name, outcome: "downgraded", reason });
        } else {
          meta = { ...meta, exclusion: true };
          if (!reason) reason = "Client excluded this explicitly";
        }
      } else if (c.key === "budget") {
        const money = parseMoney(quote)[0];
        if (!money) {
          label = "unclear";
          downgrades++;
          reason = "No amount with a currency in the quote";
          log.push({ candidate: name, outcome: "downgraded", reason });
        } else {
          const spec = moneyIsSpecific(money);
          meta = { ...meta, amount: money.amount, currency: money.currency, qualifier: money.qualifier };
          if (!spec.ok) {
            label = "unclear";
            downgrades++;
            reason = spec.reason;
            log.push({ candidate: name, outcome: "downgraded", reason });
          } else if (!reason) reason = spec.reason;
        }
      } else if (c.key === "launch_date") {
        const d = parseDates(quote, opts.now)[0];
        if (!d || d.relative || d.startDate) {
          label = "unclear";
          downgrades++;
          reason = d?.relative ? "A relative time, not a date" : d?.startDate ? "A start date, not a finish date" : "No date in the quote";
          log.push({ candidate: name, outcome: "downgraded", reason });
        } else {
          meta = { ...meta, date: d.iso ?? undefined };
        }
      } else {
        const spec = hasSpecificValue(c.value ?? "", quote, opts.language, c.key, c.source);
        if (!spec.ok) {
          label = "unclear";
          downgrades++;
          reason = spec.reason;
          log.push({ candidate: name, outcome: "downgraded", reason });
        } else if (!reason) reason = spec.reason;
      }
    }

    // Gate 3
    if (label === "confirmed") {
      const problem = commitmentProblem(text, span, c.key, !!c.exclusion);
      if (problem) {
        label = "unclear";
        downgrades++;
        reason = problem;
        log.push({ candidate: name, outcome: "downgraded", reason: `Gate 3: ${problem}` });
      }
    }

    points.push({
      id: opts.idGen(),
      label,
      key: c.key,
      title: c.title,
      value: c.value,
      quote,
      span,
      match: resolved.method,
      reason: reason || (label === "confirmed" ? "Quote exists, value is specific" : "Quote exists but the value is not settled"),
      blocks: entry?.blocks ?? "nice",
      source: c.source,
      meta,
    });
    if (resolved.method === "fuzzy") {
      log.push({ candidate: name, outcome: "kept", reason: `Gate 1: fuzzy match (${resolved.score.toFixed(2)}) → "${quote.slice(0, 60)}"` });
    }
  }

  const merged = mergePoints(points, log);
  return { points: merged, log, drops, downgrades };
}

function overlap(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

const LABEL_RANK: Record<Point["label"], number> = { confirmed: 2, unclear: 1, missing: 0 };

/** Same decision and overlapping words → one point. Code-derived points win on budget/date/pages (they carry metadata). */
export function mergePoints(points: Point[], log: GateLogEntry[]): Point[] {
  const kept: Point[] = [];
  for (const p of points) {
    const dupIdx = kept.findIndex((k) => {
      if (k.key !== p.key) return false;
      if (p.span && k.span && overlap(p.span, k.span)) return true;
      if (p.quote && k.quote && p.quote.toLowerCase() === k.quote.toLowerCase()) return true;
      if (p.key === "features" && p.value && k.value && p.value.toLowerCase() === k.value.toLowerCase()) return true;
      return false;
    });
    if (dupIdx < 0) {
      kept.push(p);
      continue;
    }
    const k = kept[dupIdx];
    // The code extractor's point wins over a model point for the same decision and words: its label and
    // value come from auditable rules. The model only adds what the code did not find. Between two
    // model points, the higher label wins, then the longer quote.
    const preferP =
      p.source === "lexicon" && k.source !== "lexicon"
        ? true
        : k.source === "lexicon" && p.source !== "lexicon"
          ? false
          : LABEL_RANK[p.label] > LABEL_RANK[k.label] || (LABEL_RANK[p.label] === LABEL_RANK[k.label] && (p.quote?.length ?? 0) > (k.quote?.length ?? 0));
    if (preferP) {
      kept[dupIdx] = { ...p, id: k.id };
      log.push({ candidate: `${k.key ?? "?"}: ${k.title}`, outcome: "merged", reason: `Merged into ${p.title} (same decision, same words)` });
    } else {
      log.push({ candidate: `${p.key ?? "?"}: ${p.title}`, outcome: "merged", reason: `Merged into ${k.title} (same decision, same words)` });
    }
  }
  return dropRefiled(kept, log);
}

const VALUE_FILLER = new Set(["and", "aur", "or", "the", "a", "an", "maybe", "optional", "possibly", "page", "pages", "bas", "only"]);

/** Order-free comparison form of a value: lower case, letters and digits only, filler words removed. */
function valueForm(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !VALUE_FILLER.has(w))
    .sort()
    .join(" ");
}

/**
 * A model point that re-files the code extractor's words under a different decision is dropped:
 * same words (overlapping spans) and the same value. Without this, "(maybe gallery)" shows up as both a
 * page and a feature, and "First batch needed by 15 January" as both the delivery date and a content deadline.
 */
function dropRefiled(points: Point[], log: GateLogEntry[]): Point[] {
  const code = points.filter((p) => p.source === "lexicon" && p.span);
  return points.filter((p) => {
    if (p.source === "lexicon" || !p.span) return true;
    const pv = valueForm(p.value);
    if (!pv) return true;
    const k = code.find((c) => c.key !== p.key && overlap(c.span!, p.span!) && (valueForm(c.value) === pv || valueForm(c.quote) === pv));
    if (!k) return true;
    log.push({ candidate: `${p.key ?? "?"}: ${p.title}`, outcome: "merged", reason: `Same words and value already filed under ${k.title}` });
    return false;
  });
}
