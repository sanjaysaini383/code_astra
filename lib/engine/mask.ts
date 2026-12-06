/**
 * Stage 1: mask personal details before the text leaves the browser / reaches the model.
 * Emails, Indian phone numbers and greeted or signed names become fixed tokens.
 * An offset table maps masked spans back to original offsets so highlights land on the real words.
 */
import type { MaskResult, OffsetEntry, Span } from "./types";

interface RawMatch {
  start: number;
  end: number;
  kind: OffsetEntry["kind"];
}

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// +91 98765 43210, 9876543210, 098765-43210, 98765-43210
const PHONE_RE = /(?:\+?91[\s-]?)?(?:0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;
const GREETING_RE = /\b(?:[Hh]i|[Hh]ii|[Hh]ello|[Hh]ey|[Dd]ear|[Nn]amaste|[Nn]amaskar|[Hh]ola)\s+([A-Z][a-zA-Z]+)(?:\s+(?:ji|bhai|sir|madam|bhaiya))?\b/g;
const SIGNOFF_RE = /\b(?:[Rr]egards|[Tt]hanks|[Tt]hank you|[Cc]heers|[Yy]ours truly|[Yy]ours|[Bb]est|[Ww]armly)\s*[,.!-]*\s*\r?\n?\s*(?:-\s*)?([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)(?=\s*(?:$|\r?\n|[,.!|-]))/g;
const INTRO_RE = /\b(?:I am|I'm|[Tt]his is|[Mm]y name is|[Mm]era naam|[Mm]yself)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/g;

const NOT_NAMES = new Set([
  "there", "team", "all", "everyone", "guys", "sir", "madam", "friend", "friends", "developer", "developers",
  "freelancer", "freelancers", "designer", "designers", "looking", "building", "opening", "running", "planning",
  "from", "in", "not", "open", "ready", "happy", "interested", "a", "an", "the", "starting", "launching",
  "sure", "new", "based", "currently", "also", "just", "very", "really", "hoping", "trying", "writing",
]);

function nameMatches(re: RegExp, text: string, out: RawMatch[]) {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const name = m[1];
    const first = name.split(/\s/)[0].toLowerCase();
    if (NOT_NAMES.has(first)) continue;
    const start = m.index + m[0].indexOf(name);
    out.push({ start, end: start + name.length, kind: "name" });
  }
}

export function findEntities(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  let m: RegExpExecArray | null;
  EMAIL_RE.lastIndex = 0;
  while ((m = EMAIL_RE.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, kind: "email" });
  PHONE_RE.lastIndex = 0;
  while ((m = PHONE_RE.exec(text))) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 12) continue;
    out.push({ start: m.index, end: m.index + m[0].length, kind: "phone" });
  }
  nameMatches(GREETING_RE, text, out);
  nameMatches(SIGNOFF_RE, text, out);
  nameMatches(INTRO_RE, text, out);
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  // drop overlaps
  const kept: RawMatch[] = [];
  let lastEnd = -1;
  for (const r of out) {
    if (r.start < lastEnd) continue;
    kept.push(r);
    lastEnd = r.end;
  }
  return kept;
}

const TOKEN_LABEL: Record<OffsetEntry["kind"], string> = { email: "EMAIL", phone: "PHONE", name: "NAME", url: "URL" };

export function maskPII(text: string): MaskResult {
  const matches = findEntities(text);
  if (!matches.length) return { masked: text, table: [] };
  const counters: Record<string, number> = {};
  const table: OffsetEntry[] = [];
  let masked = "";
  let cursor = 0;
  for (const r of matches) {
    counters[r.kind] = (counters[r.kind] ?? 0) + 1;
    const token = `[${TOKEN_LABEL[r.kind]}_${counters[r.kind]}]`;
    masked += text.slice(cursor, r.start);
    const maskedStart = masked.length;
    masked += token;
    table.push({
      token,
      kind: r.kind,
      maskedStart,
      maskedEnd: maskedStart + token.length,
      originalStart: r.start,
      originalEnd: r.end,
      original: text.slice(r.start, r.end),
    });
    cursor = r.end;
  }
  masked += text.slice(cursor);
  return { masked, table };
}

/**
 * Map one masked position back to the original text.
 * A position inside a token snaps to the token's original start (for span starts) or end (for span ends).
 */
export function mapPosition(pos: number, table: OffsetEntry[], side: "start" | "end"): number {
  let shift = 0;
  for (const e of table) {
    const tokenLen = e.maskedEnd - e.maskedStart;
    const origLen = e.originalEnd - e.originalStart;
    if (pos >= e.maskedEnd) {
      shift += origLen - tokenLen;
      continue;
    }
    if (pos > e.maskedStart && pos < e.maskedEnd) {
      return side === "start" ? e.originalStart : e.originalEnd;
    }
    if (side === "end" && pos === e.maskedEnd) {
      return e.originalEnd;
    }
    break;
  }
  return pos + shift;
}

export function restoreSpan(span: Span, table: OffsetEntry[]): Span {
  if (!table.length) return span;
  return { start: mapPosition(span.start, table, "start"), end: mapPosition(span.end, table, "end") };
}

/** Replace tokens in a masked string with the original entities (for display of masked quotes). */
export function unmaskText(masked: string, table: OffsetEntry[]): string {
  let out = masked;
  for (const e of table) out = out.split(e.token).join(e.original);
  return out;
}
