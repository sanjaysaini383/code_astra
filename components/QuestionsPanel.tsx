"use client";

import { useState } from "react";
import { FIRST_MESSAGE_CAP, entryByKey, renderQuestions } from "@/lib/engine/review";
import type { Channel, Language, Question } from "@/lib/engine/types";
import { Button, Panel, copyText } from "./ui";

const CHANNELS: { id: Channel; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "email", label: "Email" },
  { id: "markdown", label: "Markdown" },
];
const BLOCK_TEXT: Record<string, string> = { quote: "quote", start: "start", launch: "launch", nice: "nice to settle" };

export function QuestionsPanel({ questions, language, onHoverPoint }: { questions: Question[]; language: Language; onHoverPoint: (id: string | null) => void }) {
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const shown = all ? questions : questions.slice(0, FIRST_MESSAGE_CAP);
  const rendered = renderQuestions(questions, channel, all ? 0 : FIRST_MESSAGE_CAP, language);

  return (
    <Panel
      title={`Questions for the client (${questions.length})`}
      className="no-print"
      aside={
        <>
          <div className="flex border border-line rounded-sm overflow-hidden">
            {CHANNELS.map((c) => (
              <button
                key={c.id}
                onClick={() => setChannel(c.id)}
                className={`h-7 px-2 text-xs ${channel === c.id ? "bg-ink text-white" : "bg-white text-muted hover:text-ink"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            onClick={async () => {
              setCopied(await copyText(rendered));
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy message"}
          </Button>
        </>
      }
    >
      <p className="text-xs text-muted">
        One question per decision, ranked by what it blocks. The first {FIRST_MESSAGE_CAP} fit one message; the rest can wait for the reply.
      </p>
      <ol className="mt-2 flex flex-col gap-1.5">
        {shown.map((q) => {
          const entry = entryByKey(q.key);
          return (
            <li
              key={q.id}
              className="grid grid-cols-[1.5rem_1fr_auto] gap-2 text-sm border-b border-line/60 pb-1.5 last:border-0"
              onMouseEnter={() => onHoverPoint(q.pointIds[0] ?? null)}
              onMouseLeave={() => onHoverPoint(null)}
            >
              <span className="text-muted">{q.priority}.</span>
              <span>
                {q.text.whatsapp}
                {entry ? <span className="block text-xs text-muted">{entry.label}</span> : null}
              </span>
              <span className="text-[11px] text-muted text-right shrink-0">blocks: {BLOCK_TEXT[q.blocks]}</span>
            </li>
          );
        })}
      </ol>
      {questions.length > FIRST_MESSAGE_CAP ? (
        <Button variant="quiet" className="mt-2" onClick={() => setAll(!all)}>
          {all ? `Show the first ${FIRST_MESSAGE_CAP} only` : `Show all ${questions.length}`}
        </Button>
      ) : null}
      <details className="mt-3">
        <summary className="text-xs text-muted cursor-pointer">Preview the {CHANNELS.find((c) => c.id === channel)?.label} message</summary>
        <pre className="mt-1 whitespace-pre-wrap text-[13px] leading-5 bg-paper border border-line rounded-sm p-2">{rendered}</pre>
      </details>
    </Panel>
  );
}
