/**
 * Stage 2: candidate points found by code alone (lexicon and parsers).
 * Runs on the MASKED text; quotes are exact substrings so Gate 1 resolves them exactly.
 * These candidates make the engine useful with no model key at all.
 */
import { findVagueTerms } from "./lexicon";
import { entryByKey } from "./knowledge";
import { dateContext, findFeatures, findNegations, findPageLists, findSimple, findUrls, formatAmount, moneyIsSpecific, parseDates, parseMoney } from "./parse";
import type { Candidate, Language, ProjectType, Span } from "./types";

export interface CodeExtractOptions {
  now?: Date;
}

export function codeExtract(masked: string, language: Language, projectType: ProjectType, opts: CodeExtractOptions = {}): Candidate[] {
  const out: Candidate[] = [];
  const quote = (s: Span) => masked.slice(s.start, s.end);
  const allowed = (key: string) => {
    const e = entryByKey(key);
    return !!e && e.projectTypes.includes(projectType);
  };

  // Negations first so that features and vague terms inside them are skipped.
  const negations = findNegations(masked);
  for (const n of negations) {
    if (!allowed(n.key)) continue;
    out.push({
      key: n.key,
      title: `Excluded: ${n.term}`,
      value: `excluded: ${n.term}`,
      quote: quote(n.span),
      label: "confirmed",
      reason: "Client excluded this explicitly",
      exclusion: true,
      meta: { exclusion: true },
      source: "lexicon",
    });
  }

  // Vague terms
  for (const v of findVagueTerms(masked, language)) {
    if (negations.some((n) => v.span.start < n.span.end && v.span.end > n.span.start)) continue;
    const key = allowed(v.entry.key) ? v.entry.key : v.entry.category === "undecided" ? "features" : null;
    if (v.entry.category === "undecided") continue; // handled by findFeatures with the feature noun attached
    out.push({
      key,
      title: `${capitalise(v.entry.category)} word: "${v.term}"`,
      value: v.term,
      quote: v.term,
      label: "unclear",
      reason: v.entry.reason,
      meta: { vagueTerm: v.term, category: v.entry.category },
      source: "lexicon",
    });
  }

  // Money
  for (const m of parseMoney(masked)) {
    if (!allowed("budget")) continue;
    const spec = moneyIsSpecific(m);
    out.push({
      key: "budget",
      title: "Budget",
      value: formatAmount(m),
      quote: quote(m.span),
      label: spec.ok ? "confirmed" : "unclear",
      reason: spec.reason,
      meta: { amount: m.amount, currency: m.currency, qualifier: m.qualifier },
      source: "lexicon",
    });
  }

  // Dates
  for (const d of parseDates(masked, opts.now)) {
    const key = dateContext(masked, d.span) === "content" ? "content_deadline" : "launch_date";
    if (!allowed(key)) continue;
    const startDate = key === "launch_date" && d.startDate;
    out.push({
      key,
      title: key === "content_deadline" ? "Content deadline" : startDate ? "Start date" : "Launch date",
      value: d.iso ? (d.relative ? `${d.raw} (about ${humanDate(d.iso)})` : humanDate(d.iso)) : d.raw,
      quote: quote(d.span),
      label: d.relative || startDate ? "unclear" : "confirmed",
      reason: startDate ? "A start date, not a date the site must be live by" : d.relative ? "A relative time, not a date" : "Date stated",
      meta: { date: d.iso ?? undefined, relative: d.relative },
      source: "lexicon",
    });
  }

  // URLs
  for (const u of findUrls(masked)) {
    if (u.isReference && allowed("design_refs")) {
      out.push({ key: "design_refs", title: "Design reference", value: u.url, quote: quote(u.span), label: "confirmed", reason: "Named reference", source: "lexicon" });
    } else if (allowed("domain_hosting")) {
      out.push({ key: "domain_hosting", title: "Existing site or domain", value: u.url, quote: quote(u.span), label: "unclear", reason: "A site is named; is it the current site, a reference, or the domain to use?", source: "lexicon" });
    }
  }

  // Page lists
  for (const p of findPageLists(masked)) {
    if (!allowed("pages")) continue;
    if (p.pages.length) {
      out.push({ key: "pages", title: "Pages", value: p.pages.join(", "), quote: quote(p.span), label: "confirmed", reason: "Named list", source: "lexicon" });
    } else if (p.count) {
      out.push({ key: "pages", title: "Page count", value: `${p.count} pages`, quote: quote(p.span), label: "confirmed", reason: "Count stated; names still needed", source: "lexicon" });
    } else {
      out.push({ key: "pages", title: "Page count", value: quote(p.span), quote: quote(p.span), label: "unclear", reason: "A range, not a count", source: "lexicon" });
    }
  }

  // Features (named and optional)
  for (const f of findFeatures(masked, negations)) {
    if (!allowed("features")) continue;
    out.push({
      key: "features",
      title: f.optional ? `Optional: ${f.label}` : f.label,
      value: f.label,
      quote: quote(f.span),
      label: f.optional ? "unclear" : "confirmed",
      reason: f.optional ? `Undecided or optional (${f.hedge ?? "hedged"}); scope and cost impact unknown` : "Named feature",
      meta: f.optional ? { optional: true } : undefined,
      source: "lexicon",
    });
  }

  // Responsibilities, business, platform, domain, revisions, payment, maintenance, mobile
  for (const s of findSimple(masked, language, projectType)) {
    if (!allowed(s.key)) continue;
    if (negations.some((n) => s.span.start < n.span.end && s.span.end > n.span.start)) continue;
    out.push({ key: s.key, title: s.title, value: s.value, quote: quote(s.span), label: s.confirmed ? "confirmed" : "unclear", reason: s.reason, meta: s.meta, source: "lexicon" });
  }

  return out;
}

/** "2026-12-20" -> "20 Dec 2026" */
export function humanDate(iso: string): string {
  const [y, m, d] = iso.split("-").map((x) => parseInt(x, 10));
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
