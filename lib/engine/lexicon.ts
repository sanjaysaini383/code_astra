/** Stage 2a: find vague terms from the versioned lexicon. */
import { LEXICON } from "./knowledge";
import type { Language, LexiconEntry, Span } from "./types";

export interface VagueMatch {
  span: Span;
  term: string;
  entry: LexiconEntry;
}

const LETTER = /[\p{L}\p{N}]/u;

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Longest terms first so "jaldi se" wins over "jaldi" and "not in a hurry" over nothing. */
const SORTED = [...LEXICON].sort((a, b) => b.term.length - a.term.length);

export function findVagueTerms(text: string, language: Language): VagueMatch[] {
  const out: VagueMatch[] = [];
  const taken: Span[] = [];
  const lower = text.toLowerCase();
  for (const entry of SORTED) {
    if (entry.language !== "any" && entry.language !== language) {
      // English terms also apply to Hinglish text; Hinglish terms also apply to English text (code-mixing).
      const ok = (entry.language === "en" && language === "hinglish") || (entry.language === "hinglish" && language === "en");
      if (!ok) continue;
    }
    const re = new RegExp(escape(entry.term.toLowerCase()).replace(/\s+/g, "\\s+"), "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      const start = m.index;
      const end = start + m[0].length;
      const before = start > 0 ? lower[start - 1] : " ";
      const after = end < lower.length ? lower[end] : " ";
      if (LETTER.test(before) || LETTER.test(after)) continue;
      if (taken.some((t) => start < t.end && end > t.start)) continue;
      taken.push({ start, end });
      out.push({ span: { start, end }, term: text.slice(start, end), entry });
    }
  }
  return out.sort((a, b) => a.span.start - b.span.start);
}

/** True when the value is nothing but vague words (used by Gate 2). */
export function isOnlyVague(value: string, language: Language): boolean {
  const matches = findVagueTerms(value, language);
  if (!matches.length) return false;
  const stripped = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !["a", "an", "the", "and", "very", "website", "site", "design", "look", "ek", "aur", "bahut"].includes(w));
  const vagueWords = new Set(matches.flatMap((m) => m.term.toLowerCase().split(/\s+/)));
  return stripped.every((w) => vagueWords.has(w));
}
