"use client";

import { useMemo } from "react";
import type { Point } from "@/lib/engine/types";
import { Panel } from "./ui";

interface Segment {
  text: string;
  point?: Point;
}

export function buildSegments(text: string, points: Point[]): Segment[] {
  const spans = points
    .filter((p) => p.span && p.label !== "missing")
    .sort((a, b) => a.span!.start - b.span!.start || b.span!.end - a.span!.end);
  const segs: Segment[] = [];
  let pos = 0;
  for (const p of spans) {
    const { start, end } = p.span!;
    if (start < pos) continue; // overlapping span: the earlier (longer) one wins
    if (start > pos) segs.push({ text: text.slice(pos, start) });
    segs.push({ text: text.slice(start, end), point: p });
    pos = end;
  }
  if (pos < text.length) segs.push({ text: text.slice(pos) });
  return segs;
}

export function RequestPane({
  text,
  points,
  activeId,
  onSelect,
  meta,
}: {
  text: string;
  points: Point[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
  meta: { language: string; maskedEntities: number; mode: string; model: string | null; modelError?: string | null };
}) {
  const segments = useMemo(() => buildSegments(text, points), [text, points]);
  const lang = meta.language === "hi" ? "Hindi" : meta.language === "hinglish" ? "Hinglish" : "English";

  return (
    <Panel
      title="The request"
      aside={
        <span className="text-xs text-muted">
          {lang}
          {meta.maskedEntities ? ` · ${meta.maskedEntities} personal detail${meta.maskedEntities > 1 ? "s" : ""} masked before the model` : ""}
        </span>
      }
      className="no-print"
    >
      <p className="whitespace-pre-wrap leading-7 text-[15px]">
        {segments.map((s, i) =>
          s.point ? (
            <mark
              key={i}
              className={`${s.point.label === "confirmed" ? "hl-confirmed" : "hl-unclear"} ${activeId === s.point.id ? "hl-active" : ""} text-ink rounded-sm px-px`}
              title={`${s.point.label === "confirmed" ? "Confirmed" : "Unclear"}: ${s.point.title}`}
              onClick={() => onSelect(activeId === s.point!.id ? null : s.point!.id)}
            >
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </p>
      <p className="mt-3 text-xs text-muted">
        <span className="inline-block w-3 h-3 align-[-2px] mr-1 bg-ok-bg border-b-2 border-ok" /> Confirmed&nbsp;&nbsp;
        <span className="inline-block w-3 h-3 align-[-2px] mr-1 bg-unclear-bg border-b-2 border-unclear" /> Unclear&nbsp;&nbsp; Click a highlight to find
        its point.
      </p>
    </Panel>
  );
}
