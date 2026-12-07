import type { Metadata } from "next";
import { DECISION_MAP, GROUPS, LEXICON } from "@/lib/engine/review";

export const metadata: Metadata = { title: "How BriefReady works" };

const STAGES = [
  {
    n: 1,
    title: "Mask personal data",
    text: "Emails, phone numbers and greeted or signed names are replaced with tokens before any model sees the text. An offset table maps every token back, so quotes still point at the original words.",
  },
  {
    n: 2,
    title: "Read what the code can read",
    text: "A rule-based extractor reads money (15k, 1.5L, ₹25,000 fixed), dates (absolute, relative, Hinglish), URLs, page lists, named and optional features, exclusions (\"no blog\", \"login nahi chahiye\"), responsibilities and the business. This runs with no model key at all.",
  },
  {
    n: 3,
    title: "Ask the model for candidates",
    text: "When a key is configured, Gemini 3.5 Flash Lite proposes further points as JSON, each with a verbatim quote. It cannot write the brief and it cannot label anything Missing. Its output is a proposal, not a result.",
  },
  {
    n: 4,
    title: "Gate every candidate",
    text: "Gate 1: the quote must exist in the request (exact, then normalised, then a fuzzy match at 85% similarity or better); the quote is replaced by the real substring. Gate 2: a Confirmed value must be specific. A budget needs a currency and no hedge; a launch date must be absolute and not a start date; an exclusion must contain a negation; a vague-only value is downgraded to Unclear. Gate 3: the sentence must read as a commitment. A specific value that the client asked about, made conditional, took back a clause later, said they were unsure of, or attributed to someone else's site is downgraded to Unclear with the reason shown.",
  },
  {
    n: 5,
    title: "Diff against the Decision Map",
    text: "Each project type has a list of decisions a quote depends on. Anything the request never touched is listed as Missing. Every Unclear or Missing point becomes one question, ranked by what it blocks: the quote first, then the start, then launch.",
  },
  {
    n: 6,
    title: "Assemble the brief in code",
    text: "The brief is built from Confirmed points only. Every other field reads \"To be confirmed\", with the client's hedged words as a note. The checklist, the summary and the Markdown export come from the same data, so nothing is written twice.",
  },
];

export default function HowItWorks() {
  return (
    <div className="mx-auto max-w-[860px] px-4 sm:px-6 pt-14 pb-10">
      <div className="enter">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Six stages</p>
        <h1 className="mt-2 text-[34px] sm:text-[40px] font-bold tracking-tight leading-[1.1]">How it works</h1>
        <p className="mt-3 text-muted text-[16px] leading-7 max-w-[620px]">
          BriefReady is a six-stage pipeline. The language model is one stage of six and never has the last word; the labels are decided by code that
          can show its evidence.
        </p>
      </div>

      <ol className="mt-10 border-t border-ink">
        {STAGES.map((s, i) => (
          <li key={s.n} className="enter grid grid-cols-[3rem_1fr] gap-4 border-b border-line py-5" style={{ "--i": i + 1 } as React.CSSProperties}>
            <span className="inline-flex w-9 h-9 items-center justify-center bg-ink text-white font-bold rounded-sm tnum">{s.n}</span>
            <div>
              <h2 className="font-bold text-[17px]">{s.title}</h2>
              <p className="text-sm text-muted mt-1.5 leading-6">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-12 text-xl font-bold">The three labels</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3 text-sm">
        <div className="border border-ok-line bg-ok-bg rounded-md p-4">
          <dt className="font-bold text-ok">Confirmed</dt>
          <dd className="mt-1 text-ink leading-6">The client stated it with a specific value, and the quote is in the request. Only these build the brief.</dd>
        </div>
        <div className="border border-unclear-line bg-unclear-bg rounded-md p-4">
          <dt className="font-bold text-unclear">Unclear</dt>
          <dd className="mt-1 text-ink leading-6">The client mentioned it, but with a vague, hedged, relative or currency-less value. One question each.</dd>
        </div>
        <div className="border border-missing-line bg-missing-bg rounded-md p-4">
          <dt className="font-bold text-missing">Missing</dt>
          <dd className="mt-1 text-ink leading-6">The request never touched it. Listed from the Decision Map for the project type, not guessed.</dd>
        </div>
      </dl>

      <h2 className="mt-12 text-xl font-bold">What the tool never does</h2>
      <ul className="mt-3 list-disc ml-5 text-sm text-ink leading-6">
        <li>It never writes a value the client did not state. A number without a currency stays Unclear.</li>
        <li>It never shows a quote that is not in the request. Candidates with invented quotes are dropped and logged.</li>
        <li>It never sends personal data to the model. Names, emails and phone numbers are masked first.</li>
        <li>It never stores the request on a server. Drafts live in this browser only.</li>
        <li>It never connects to WhatsApp, email or a CRM. You copy, you send.</li>
      </ul>

      <h2 className="mt-12 text-xl font-bold">The Decision Map</h2>
      <p className="mt-1 text-sm text-muted tnum">
        {DECISION_MAP.length} decisions in {GROUPS.length} groups, filtered by project type. The lexicon of vague words has {LEXICON.length} entries in
        English, Hinglish and Hindi.
      </p>
      <div className="mt-3 border border-line rounded-md overflow-hidden bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone">
            <tr className="text-left">
              <th className="px-3 py-2 border-b border-ink font-semibold">Decision</th>
              <th className="px-3 py-2 border-b border-ink font-semibold">Group</th>
              <th className="px-3 py-2 border-b border-ink font-semibold">Blocks</th>
              <th className="px-3 py-2 border-b border-ink font-semibold">Why it matters</th>
            </tr>
          </thead>
          <tbody>
            {DECISION_MAP.map((e) => (
              <tr key={e.key} className="border-t border-line align-top hover:bg-paper">
                <td className="px-3 py-2 font-medium">{e.label}</td>
                <td className="px-3 py-2 text-muted">{GROUPS.find((g) => g.id === e.group)?.label}</td>
                <td className="px-3 py-2 text-muted">{e.blocks}</td>
                <td className="px-3 py-2 text-muted">{e.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
