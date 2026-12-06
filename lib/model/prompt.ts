/**
 * Prompts. The extraction prompt is deliberately narrow: propose candidates with verbatim quotes.
 * The baseline prompt is the naive one-shot "write the brief" approach, used only by the eval harness
 * so the Trust page can show what the gates change.
 */
import { entriesFor } from "../engine/knowledge";
import type { Language, ProjectType } from "../engine/types";

export function extractionSystemPrompt(projectType: ProjectType, language: Language): string {
  const keys = entriesFor(projectType)
    .map((e) => `- ${e.key}: ${e.label}. ${e.reason}`)
    .join("\n");
  const lang =
    language === "hi"
      ? "The request is in Hindi (Devanagari). Quote in Devanagari exactly as written. Titles and values in English."
      : language === "hinglish"
        ? "The request is in Hinglish (Hindi words in Latin script). Quote exactly as written. Titles and values in English."
        : "The request is in English.";
  return `You read a client's project request sent to a freelancer and list the decisions the client has actually stated.
Return JSON only, matching the schema. Each item is one point with:
- key: one of the decision keys below.
- title: short English name of the point (max 8 words).
- value: the stated value, normalised briefly (e.g. "₹15,000", "home, menu, about, contact", "20 Dec"). Do not add anything that is not in the quote.
- quote: the client's exact words that state this point, copied character for character from the request (max 20 words, one contiguous passage, no ellipsis, no paraphrase, no merging of separate sentences).
- label: "confirmed" only when the quote contains a specific value (a number with currency, an absolute date, a named list, a URL, a yes/no decision, a named responsibility). "unclear" when the client mentioned the topic but with a vague, hedged or relative word (modern, quickly, around 15k, maybe, if possible, asap, next month, jaldi, sasta).
- reason: one short sentence on why that label.
- exclusion: true only when the client explicitly says they do NOT want something ("no blog", "login nahi chahiye"). The quote must contain the negation.

Rules:
1. Never infer. If the request does not say who writes the text, do not output copy_owner. Missing decisions are computed elsewhere.
2. Placeholders like [NAME_1], [EMAIL_1], [PHONE_1] are masked personal data. Do not output them as values; you may quote around them.
3. One point per stated decision. A page list is one point under "pages". Each named feature is its own "features" point.
4. A number without a currency is "unclear". A speed word is not a date. A start date is not a launch date.
5. If nothing is stated, return {"points": []}.
${lang}

Decision keys for a ${projectType} project:
${keys}`;
}

export function baselineSystemPrompt(projectType: ProjectType): string {
  const keys = entriesFor(projectType)
    .map((e) => `- ${e.key}: ${e.label}`)
    .join("\n");
  return `You are an assistant that turns a client's project request into a project brief for a freelancer.
Return JSON only: {"points": [{"key", "title", "value", "quote", "label", "reason"}]}.
For every decision key below, output a point: label "confirmed" if the client stated it, "unclear" if it is vague or needs confirmation. Include a quote from the request supporting each point and a normalised value.
Decision keys for a ${projectType} project:
${keys}`;
}
