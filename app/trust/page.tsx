import type { Metadata } from "next";
import results from "@/eval/results.json";

export const metadata: Metadata = { title: "Trust: how BriefReady is measured" };

interface Metrics {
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
interface Condition {
  label: string;
  metrics: Metrics;
  /** Requests whose model call still failed after retries (they fell back to code-only output). */
  modelErrors?: number;
}
interface Results {
  runAt: string;
  engineVersion: string;
  setVersion: string;
  model: string | null;
  set: { items: number; byLanguage: Record<string, number>; byProjectType: Record<string, number>; byStyle: Record<string, number>; goldPoints: number };
  conditions: Record<string, Condition>;
}

const data = results as unknown as Results;
const ORDER = ["baseline", "codeOnly", "engineModel"];
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const ROWS: { key: keyof Metrics; label: string; hint: string; lowerIsBetter?: boolean; counts?: [keyof Metrics, keyof Metrics] }[] = [
  { key: "inventedFactRate", label: "Invented-fact rate", hint: "Confirmed points the client never settled. The headline promise: this should be zero.", lowerIsBetter: true, counts: ["inventedFacts", "confirmedOutput"] },
  { key: "quoteHallucinationRate", label: "Quote hallucination rate", hint: "Quotes that are not in the request. The gates make this zero by construction.", lowerIsBetter: true, counts: ["badQuotes", "quotedPoints"] },
  { key: "deliverableRecall", label: "Recall of stated decisions", hint: "Decisions the client did settle that the tool marked Confirmed.", counts: ["recalledConfirmed", "goldConfirmed"] },
  { key: "labelAccuracy", label: "Label accuracy", hint: "Confirmed and Unclear labels that match the hand-labelled set.", counts: ["correctLabels", "goldLabelled"] },
  { key: "excludedRecall", label: "Exclusions caught", hint: "Explicit \"no blog\" style scope-outs found.", counts: ["recalledExcluded", "goldExcluded"] },
];

export default function Trust() {
  const conds = ORDER.filter((k) => data.conditions[k]).map((k) => ({ id: k, ...data.conditions[k] }));
  return (
    <div className="mx-auto max-w-[920px] px-4 sm:px-6 pt-14 pb-10">
      <div className="enter">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Measured, not claimed</p>
        <h1 className="mt-2 text-[34px] sm:text-[40px] font-bold tracking-tight leading-[1.1]">Trust</h1>
        <p className="mt-3 text-muted text-[16px] leading-7 max-w-[640px]">
          Every number here comes from running the engine over a hand-labelled set of {data.set.items} client requests and comparing the output with
          the labels. The set, the harness and the labels are in the repository; run <code className="text-ink text-[14px]">npm run eval</code> to
          reproduce.
        </p>
      </div>

      <h2 className="mt-10 text-xl font-bold">The evaluation set</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3 text-sm">
        <Stat i={1} label="Requests" value={String(data.set.items)} sub={Object.entries(data.set.byLanguage).map(([k, v]) => `${v} ${langName(k)}`).join(", ")} />
        <Stat i={2} label="Project types" value={Object.keys(data.set.byProjectType).length.toString()} sub={Object.entries(data.set.byProjectType).map(([k, v]) => `${v} ${k}`).join(", ")} />
        <Stat i={3} label="Labelled points" value={String(data.set.goldPoints)} sub={Object.entries(data.set.byStyle).map(([k, v]) => `${v} ${k}`).join(", ") + " requests"} />
      </div>
      <p className="mt-3 text-xs text-muted leading-5 max-w-[720px]">
        All requests are original and fictional, written to the patterns found in the Round 1 study of 15 real public requests. Names, phone numbers and
        emails in them are made up. Labels were written by hand before the engine was tuned on them; the engine was then improved against this set, so
        treat the numbers as an in-sample ceiling, not a field result.
      </p>

      <h2 className="mt-10 text-xl font-bold">Results</h2>
      <p className="mt-1 text-sm text-muted tnum">
        Engine {data.engineVersion}, set {data.setVersion}, run {new Date(data.runAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.
        {data.model ? ` Model conditions used ${data.model}.` : " Model conditions have not been run on this build; only the code-only engine is shown."}
        {conds
          .filter((c) => (c.modelErrors ?? 0) > 0)
          .map((c) => ` In "${c.label}", ${c.modelErrors} of ${data.set.items} requests fell back to code-only output after a model error.`)
          .join("")}
      </p>
      <div className="mt-3 border border-line rounded-md overflow-x-auto bg-white shadow-sheet">
        <table className="w-full text-sm">
          <thead className="bg-stone">
            <tr className="text-left">
              <th className="px-3 py-2 border-b border-ink font-semibold">Measure</th>
              {conds.map((c) => (
                <th key={c.id} className={`px-3 py-2 border-b border-ink font-semibold ${c.id === "engineModel" ? "bg-ok-bg" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.key} className="border-t border-line align-top">
                <td className="px-3 py-2.5">
                  <span className="font-medium">{r.label}</span>
                  <span className="block text-xs text-muted leading-5">{r.hint}</span>
                </td>
                {conds.map((c) => {
                  const v = c.metrics[r.key] as number;
                  const good = r.lowerIsBetter ? v === 0 : v >= 0.8;
                  return (
                    <td key={c.id} className={`px-3 py-2.5 ${c.id === "engineModel" ? "bg-ok-bg/50" : ""}`}>
                      <span className={`font-mono tnum text-[15px] ${good ? "text-ok" : "text-ink"}`}>{pct(v)}</span>
                      {r.counts ? (
                        <span className="block text-xs text-muted tnum">
                          {c.metrics[r.counts[0]]} of {c.metrics[r.counts[1]]}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t border-line">
              <td className="px-3 py-2.5">
                <span className="font-medium">Time per request</span>
                <span className="block text-xs text-muted leading-5">Wall time, including the model call where one is made.</span>
              </td>
              {conds.map((c) => (
                <td key={c.id} className={`px-3 py-2.5 font-mono tnum ${c.id === "engineModel" ? "bg-ok-bg/50" : ""}`}>
                  {c.metrics.avgMs} ms
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <h2 className="mt-10 text-xl font-bold">How to read this</h2>
      <ul className="mt-3 list-disc ml-5 text-sm leading-6">
        <li>
          <strong>Invented facts</strong> are the failure the tool exists to prevent. A one-shot prompt that writes the brief directly tends to fill gaps
          with plausible values; the gates stop that by refusing any Confirmed point without a verbatim, specific quote.
        </li>
        <li>
          <strong>Recall</strong> is where the code-only engine is weakest: rule-based parsers miss phrasing they have not seen. The model stage exists
          to raise recall. The gates keep every quote real, but they do not yet check that the model filed a statement under the right decision, so
          a few real statements end up under the wrong heading and count as invented here.
        </li>
        <li>
          <strong>Label accuracy</strong> counts a decision as right only if the client&rsquo;s settled points come out Confirmed and the hedged ones
          come out Unclear and not Confirmed.
        </li>
        <li>
          Two engine outputs disagree with the labels on purpose: a feature the client named inside a question is Unclear, and a feature the client
          named plainly is Confirmed even when the labeller folded it into another decision.
        </li>
      </ul>

      <h2 className="mt-10 text-xl font-bold">What is not measured yet</h2>
      <ul className="mt-3 list-disc ml-5 text-sm text-muted leading-6">
        <li>Question usefulness: whether a client actually answers the ranked questions. Round 3 adds the client answer page to measure this.</li>
        <li>Field results on real requests: the set is fictional; real pastes will be messier than the messiest item here.</li>
        <li>Time saved per brief: the user tests collect this by hand; see the project README for the current numbers.</li>
      </ul>
    </div>
  );
}

function Stat({ label, value, sub, i }: { label: string; value: string; sub: string; i: number }) {
  return (
    <div className="enter border border-line rounded-md p-4 bg-white" style={{ "--i": i } as React.CSSProperties}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 text-[28px] font-bold tnum leading-none">{value}</p>
      <p className="mt-2 text-xs text-muted">{sub}</p>
    </div>
  );
}

function langName(k: string): string {
  return k === "hi" ? "Hindi" : k === "hinglish" ? "Hinglish" : "English";
}
