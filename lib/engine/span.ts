/**
 * Span resolution (Gate 1 support).
 * Resolves a quote string to an exact character span in a text:
 *   1. exact substring (case-sensitive, then case-insensitive)
 *   2. normalised match (lower-case, punctuation stripped, whitespace collapsed) via an index map
 *   3. fuzzy token-window match scored by Levenshtein similarity (for Hinglish spelling variation)
 * Whatever succeeds, the caller replaces the quote with text.slice(start, end).
 */
import type { MatchMethod, Span } from "./types";

export interface NormMap {
  norm: string;
  /** starts[i] = index in source of the character that produced norm[i] */
  starts: number[];
  /** ends[i] = index in source just after that character */
  ends: number[];
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function normalise(text: string): NormMap {
  const norm: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  for (const ch of text) {
    const len = ch.length;
    if (LETTER_OR_DIGIT.test(ch)) {
      let lower = ch.toLowerCase();
      if (lower.length !== len) lower = ch;
      norm.push(lower);
      starts.push(i);
      ends.push(i + len);
    } else if (norm.length > 0 && norm[norm.length - 1] !== " ") {
      norm.push(" ");
      starts.push(i);
      ends.push(i + len);
    }
    i += len;
  }
  while (norm.length && norm[norm.length - 1] === " ") {
    norm.pop();
    starts.pop();
    ends.pop();
  }
  return { norm: norm.join(""), starts, ends };
}

export function normaliseString(text: string): string {
  return normalise(text).norm;
}

/** Two-row Levenshtein distance. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const m = Math.max(a.length, b.length);
  if (m === 0) return 1;
  return 1 - levenshtein(a, b) / m;
}

const QUOTE_TRIM = /^[\s"'“”‘’«»`…\-–—]+|[\s"'“”‘’«»`…]+$/g;

export function cleanQuote(quote: string): string {
  return quote.replace(QUOTE_TRIM, "").trim();
}

export interface ResolvedSpan {
  span: Span;
  method: MatchMethod;
  score: number;
}

interface Token {
  start: number;
  end: number;
}

function tokenise(text: string): Token[] {
  const out: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ start: m.index, end: m.index + m[0].length });
  return out;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
function textBoundaryOk(text: string, idx: number, len: number): boolean {
  const first = text[idx];
  const last = text[idx + len - 1];
  const before = idx === 0 || !WORD_CHAR.test(text[idx - 1]) || !WORD_CHAR.test(first);
  const after = idx + len >= text.length || !WORD_CHAR.test(text[idx + len]) || !WORD_CHAR.test(last);
  return before && after;
}

function boundaryOk(norm: string, idx: number, len: number): boolean {
  const before = idx === 0 || norm[idx - 1] === " ";
  const after = idx + len === norm.length || norm[idx + len] === " ";
  return before && after;
}

/**
 * Resolve `quote` inside `text`. Returns null when no attempt clears the bar.
 * `threshold` is the fuzzy similarity floor (tuned on the evaluation set; 0.85 by default).
 */
export function resolveSpan(quote: string, text: string, threshold = 0.85): ResolvedSpan | null {
  const q = cleanQuote(quote);
  if (!q) return null;

  // 1. exact (word boundaries required, so "quick" never resolves inside "quickly")
  let idx = text.indexOf(q);
  while (idx >= 0) {
    if (textBoundaryOk(text, idx, q.length)) return { span: { start: idx, end: idx + q.length }, method: "exact", score: 1 };
    idx = text.indexOf(q, idx + 1);
  }
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  if (lowerText.length === text.length && lowerQ.length === q.length) {
    idx = lowerText.indexOf(lowerQ);
    while (idx >= 0) {
      if (textBoundaryOk(text, idx, q.length)) return { span: { start: idx, end: idx + q.length }, method: "exact", score: 1 };
      idx = lowerText.indexOf(lowerQ, idx + 1);
    }
  }

  // 2. normalised with index map
  const nq = normaliseString(q);
  if (!nq) return null;
  const nt = normalise(text);
  let from = 0;
  while ((idx = nt.norm.indexOf(nq, from)) >= 0) {
    if (boundaryOk(nt.norm, idx, nq.length)) {
      return {
        span: { start: nt.starts[idx], end: nt.ends[idx + nq.length - 1] },
        method: "normalised",
        score: 1,
      };
    }
    from = idx + 1;
  }

  // 3. fuzzy token windows
  const tokens = tokenise(text);
  if (!tokens.length) return null;
  const n = nq.split(" ").length;
  let best: ResolvedSpan | null = null;
  const sizes = n === 1 ? [1, 2] : [n, n - 1, n + 1];
  for (const size of sizes) {
    if (size < 1 || size > tokens.length) continue;
    for (let i = 0; i + size <= tokens.length; i++) {
      const start = tokens[i].start;
      const end = tokens[i + size - 1].end;
      const window = normaliseString(text.slice(start, end));
      if (!window) continue;
      if (Math.abs(window.length - nq.length) > Math.max(3, nq.length * 0.4)) continue;
      const score = similarity(nq, window);
      if (score >= threshold && (!best || score > best.score)) {
        best = { span: { start, end }, method: "fuzzy", score };
      }
    }
  }
  return best;
}
