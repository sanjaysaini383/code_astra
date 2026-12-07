/**
 * Gate 3: commitment.
 *
 * Gate 2 asks whether a value is specific. A value can be specific and still not be settled: the client
 * asked about it, made it conditional, took it back a clause later, said they were not sure, or was
 * describing someone else's site. "Launch by 10 March. Actually scratch that" has a perfectly specific
 * date that nobody committed to. This gate reads the sentence the quote sits in (and the start of the
 * next one, for retractions) and returns a reason to downgrade, or null.
 */
import type { Span } from "./types";

/** A sentence ends at . ! ? or the Hindi danda when followed by space or end of text, or at a line break. */
const BOUNDARY = /[.!?।](?=\s|$)|\n/g;

interface SentenceContext {
  sentence: string;
  /** The clause the quote sits in: the sentence cut at commas, semicolons and spaced dashes. */
  clause: string;
  /** The clause before it, in the same sentence. */
  prevClause: string;
  /** The first 80 characters of the following sentence. */
  next: string;
  /** The quote's own clause ends with a question mark. Clause-level, so "how much u charge??" at the end of a
   *  run-on message does not turn every earlier statement into a question. */
  isQuestion: boolean;
}

const CLAUSE_CUT = /[,;]|\s[-–—]\s/g;

export function sentenceAround(text: string, span: Span): SentenceContext {
  let start = 0;
  let end = text.length;
  let nextEnd = text.length;
  BOUNDARY.lastIndex = 0;
  let m: RegExpExecArray | null;
  let pastEnd = false;
  while ((m = BOUNDARY.exec(text))) {
    const at = m.index;
    if (at < span.start) start = at + m[0].length;
    else if (!pastEnd && at >= span.end) {
      end = at + (m[0] === "\n" ? 0 : m[0].length);
      pastEnd = true;
    } else if (pastEnd) {
      nextEnd = at + m[0].length;
      break;
    }
  }
  const sentence = text.slice(start, end);
  // Clause boundaries relative to the span.
  let cStart = start;
  let cEnd = end;
  let pStart = start;
  CLAUSE_CUT.lastIndex = 0;
  let c: RegExpExecArray | null;
  while ((c = CLAUSE_CUT.exec(sentence))) {
    const at = start + c.index;
    if (at < span.start) {
      pStart = cStart;
      cStart = at + c[0].length;
    } else if (at >= span.end) {
      cEnd = at;
      break;
    }
  }
  const clause = text.slice(cStart, cEnd);
  return {
    sentence,
    clause,
    prevClause: text.slice(pStart, cStart),
    next: text.slice(end, Math.min(nextEnd, end + 80)),
    isQuestion: /\?\s*$/.test(clause.trim()),
  };
}

// Words that make a sentence conditional on something not yet true.
const CONDITION =
  /\b(?:if|agar|in case|depending on|depends on|subject to|provided that|unless|ho sake to|possible ho to|agar possible)\b|\b(?:we|i|hum|main|you|aap)\s+(?:could|might|may)\b\s+(?:also\s+)?(?:add|include|want|need|do|get|go|put|have)\b/i;
// "if" phrases that are not conditions on the decision itself.
const CONDITION_EXCEPT = /\b(?:let me know if|tell (?:me|us) if|ask if|if you (?:have|need) any|if (?:any|there are any) (?:questions|doubts|queries))\b/i;
// The decision is deferred to a later phase: only for scope items, because "we will send the text later" is still a decision.
const DEFERRED =
  /\b(?:maybe|perhaps|possibly|shayad|probably)\b[^.!?]{0,40}\b(?:later|baad|future|phase|next|afterwards|someday)\b|\b(?:later on|baad mein|baad me|future mein|future me|in (?:the )?future|next phase|phase ?(?:2|two|ii)|second phase|v2|version 2|someday)\b/i;
const SCOPE_KEYS = new Set(["features", "pages", "app_platforms", "data_integrations", "brand_deliverables", "content_deliverables", "users"]);
// A preference or a soft target, not a commitment.
const HEDGE = /\b(?:ideally|tentative|tentatively|flexible|not a hard (?:deadline|date)|not (?:strict|rigid|fixed|final|finalised|finalized|decided|confirmed|certain)|if possible|roughly|approx(?:imately)?|ballpark|give or take|socha hai|soch rahe|soch raha|soch rahi)\b/i;
// Something said earlier is withdrawn, or belongs to an earlier project.
const RETRACTION =
  /\b(?:scratch that|forget (?:that|it)|ignore (?:that|it)|cancel that|never ?mind|on second thought|changed (?:my|our) mind|change of plan|correction|wait,? no|no,? wait|nahi nahi|nahi wait|rehne do|chhod do|chhodo|ruko)\b|\b(?:old|previous|earlier|last|purana|purane|purani|pehle wala|pehle wale|pehle wali|pichhle|pichle)\s+(?:project|quote|quotation|estimate|plan|site|website|version|brief|requirement|developer|vendor|agency|guy|wala|wali)\b|\bwas (?:for|from) the (?:old|previous|earlier|last)\b|\bthat was the old\b|\bno longer\b|\bnot (?:fixed|final|finalised|finalized|decided|confirmed|needed any ?more)\b|\b(?:final|tay|pakka|confirm|decide) nahi\b/i;
const RETRACTION_NEXT =
  /^\W*(?:(?:actually|arre|haan|umm|hmm|ok|okay|sorry|wait|oh|no)[,\s]+)?(?:scratch that|forget (?:that|it)|ignore (?:that|it)|cancel that|never ?mind|on second thought|changed (?:my|our) mind|change of plan|correction|wait,? no|no,? wait|nahi nahi|rehne do|chhod do|chhodo|ruko|(?:the|that|this|woh|wo|ye|yeh|it|that'?s|it'?s)\s+[a-z ]{0,20}(?:not|nahi)\s+(?:fixed|final|finalised|finalized|decided|confirmed|sure|certain|pakka|tay)\b)/i;
// The sentence is about another party's site, quote or project.
const OTHER_PARTY =
  /\b(?:competitor'?s?|competitors'|rival'?s?|friend'?s|friend ka|friend ki|dost ka|dost ki|cousin'?s|brother'?s|sister'?s|neighbour'?s|neighbor'?s|their (?:site|website|app|page|agency|company)|his (?:site|website|app)|her (?:site|website|app)|someone else'?s|another (?:company|firm|agency|developer|vendor)|other (?:agency|developer|freelancer|vendor)|(?:previous|last|earlier|old) (?:developer|agency|freelancer|vendor|guy)|(?:current|existing|old|purani|purana) (?:site|website|app)|unki (?:site|website|app)|un ki (?:site|website))\b|\b(?:quoted (?:us|me)\b|(?:we |i )?were quoted|had quoted|ne quote (?:diya|kiya))/i;
// The client has not made up their mind.
const UNCERTAIN =
  /\b(?:not sure|not certain|unsure|no idea|don'?t know|dunno|will (?:check|confirm|get back|let you know|update you|revert|decide|think)|need to (?:check|confirm|ask|discuss|decide|think)|have to (?:check|confirm|ask|discuss|decide)|let me (?:check|confirm|ask|think)|yet to (?:decide|confirm|finalise|finalize)|haven'?t (?:decided|finalised|finalized|confirmed)|to be (?:decided|confirmed|finalised|finalized)|tbd|tbc|open to (?:suggestions|other options|alternatives|ideas|anything)|you (?:decide|choose|suggest|tell (?:me|us))|your call|up to you|aap (?:decide|bata|suggest)|pata nahi|pata nhi|dekhna padega|dekh ke (?:batata|bataunga|bataungi|batayenge)|dekh kar (?:batata|bataunga|bataungi)|confirm (?:karke|kar ke) (?:batata|bataunga|bataungi|batayenge)|baad mein (?:batata|bataunga|bataungi|batayenge|baat)|puch ke|pucch ke|sochna padega|abhi (?:tay|decide|final) nahi|decide nahi|final nahi)\b/i;
const UNCERTAIN_NEXT = new RegExp(`^\\W*(?:(?:actually|arre|haan|umm|hmm|ok|okay|sorry|wait|oh|but|lekin|par)[,\\s]+)?(?:${UNCERTAIN.source.slice(2, -2)})`, "i");

const QUESTION_EXEMPT = new Set(["business"]);
const OTHER_PARTY_EXEMPT = new Set(["business", "design_refs"]);

/**
 * Returns the reason this point is not a commitment, or null when the sentence reads as settled.
 * `text` is in the same coordinates as `span` (the masked text inside the gates).
 */
export function commitmentProblem(text: string, span: Span, key: string | null, exclusion = false): string | null {
  const ctx = sentenceAround(text, span);
  const s = ctx.sentence;
  const k = key ?? "";

  if (ctx.isQuestion && !QUESTION_EXEMPT.has(k)) return "The client asked this as a question, so it is not settled";
  if (RETRACTION.test(s) || RETRACTION_NEXT.test(ctx.next)) return "The client takes this back or says it belongs to an earlier plan";
  // An exclusion stays the client's own decision even when it mentions someone else's site ("my cousin's site has
  // online ordering but I don't need that").
  if (!exclusion && !OTHER_PARTY_EXEMPT.has(k) && OTHER_PARTY.test(s)) return "This describes someone else's site, quote or project, not this one";
  if (UNCERTAIN.test(s) || UNCERTAIN_NEXT.test(ctx.next)) return "The client says they have not decided this yet";
  // A condition reaches its own clause and the one before it ("If the budget allows, we could add a blog"), not a
  // whole run-on message.
  const near = `${ctx.prevClause} ${ctx.clause}`;
  if (CONDITION.test(near) && !CONDITION_EXCEPT.test(near)) return "This depends on a condition that is not settled";
  if (HEDGE.test(s)) return "A preference or soft target, not a commitment";
  // Deferral is read in the quote's own clause: "Android only for now; iOS maybe in phase 2" defers iOS, not Android.
  if (SCOPE_KEYS.has(k) && DEFERRED.test(ctx.clause)) return "Deferred to a later phase, so not part of this scope";
  return null;
}
