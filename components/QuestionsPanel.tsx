"use client";

import { useState } from "react";
import { FIRST_MESSAGE_CAP, entryByKey, renderQuestions } from "@/lib/engine/review";
import type { Channel, Language, Question } from "@/lib/engine/types";
import { Button, CopyButton, Panel, Segmented } from "./ui";

const CHANNELS: { id: Channel; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "email", label: "Email" },
  { id: "markdown", label: "Markdown" },
];
const BLOCK_TEXT: Record<string, string> = { quote: "quote", start: "start", launch: "launch", nice: "nice to settle" };

export function QuestionsPanel({
  questions,
  language,
  onHoverPoint,
  style,
}: {
  questions: Question[];
  language: Language;
  onHoverPoint: (id: string | null) => void;
  style?: React.CSSProperties;
}) {
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [all, setAll] = useState(false);
  const shown = all ? questions : questions.slice(0, FIRST_MESSAGE_CAP);
  const rendered = renderQuestions(questions, channel, all ? 0 : FIRST_MESSAGE_CAP, language);

  return (
    <Panel
      title={
        <>
          Questions for the client <span className="text-muted font-normal tnum">({questions.length})</span>
        </>
      }
      className="no-print enter"
      style={style}
      aside={
        <>
          <Segmented options={CHANNELS} value={channel} onChange={setChannel} />
          <CopyButton variant="primary" text={rendered} label="Copy message" />
        </>
      }
    >
      <p className="text-xs text-muted">
        One question per decision, ranked by what it blocks. The first {FIRST_MESSAGE_CAP} fit one message; the rest can wait for the reply.
      </p>
      <ol className="mt-3 flex flex-col">
        {shown.map((q) => {
          const entry = entryByKey(q.key);
          return (
            <li
              key={q.id}
              className="grid grid-cols-[1.75rem_1fr_auto] gap-2 text-sm py-2 border-t border-line first:border-0 first:pt-0 hover:bg-paper -mx-1 px-1 rounded-sm"
              onMouseEnter={() => onHoverPoint(q.pointIds[0] ?? null)}
              onMouseLeave={() => onHoverPoint(null)}
            >
              <span className="text-muted tnum font-medium">{q.priority}.</span>
              <span className="leading-6">
                {q.text.whatsapp}
                {entry ? <span className="block text-xs text-muted leading-5">{entry.label}</span> : null}
              </span>
              <span className="text-[11px] text-muted text-right shrink-0 pt-1">blocks: {BLOCK_TEXT[q.blocks]}</span>
            </li>
          );
        })}
      </ol>
      {questions.length > FIRST_MESSAGE_CAP ? (
        <Button variant="quiet" className="mt-2 -ml-2" onClick={() => setAll(!all)}>
          {all ? `Show the first ${FIRST_MESSAGE_CAP} only` : `Show all ${questions.length}`}
        </Button>
      ) : null}
      <details className="mt-3">
        <summary className="text-xs text-muted cursor-pointer hover:text-ink">Preview the {CHANNELS.find((c) => c.id === channel)?.label} message</summary>
        <pre className="mt-2 whitespace-pre-wrap text-[13px] leading-5 bg-stone border border-line rounded-sm p-3">{rendered}</pre>
      </details>
    </Panel>
  );
}
