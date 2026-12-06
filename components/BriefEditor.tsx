"use client";

import { useState } from "react";
import { GROUPS, TBC, renderBriefMarkdown } from "@/lib/engine/review";
import type { Brief, BriefField } from "@/lib/engine/types";
import { Button, Check, CopyButton, Panel, Tag } from "./ui";

export type Overrides = Record<string, string>;

/** Apply the user's typed answers to "To be confirmed" fields, clearly marked as not from the request. */
export function applyOverrides(brief: Brief, overrides: Overrides): Brief {
  const fields = brief.fields.map((f) =>
    overrides[f.key]?.trim() ? { ...f, value: overrides[f.key].trim(), tbc: false, note: "entered by you, not in the client's request" } : f,
  );
  const checklist = brief.checklist.map((c) => {
    const key = c.text.startsWith("Live by") ? "launch_date" : c.text.startsWith("Definition of done") ? "acceptance" : null;
    if (key && overrides[key]?.trim()) return { ...c, text: `${c.text.split(":")[0]}: ${overrides[key].trim()} (entered by you)`, status: "confirmed" as const };
    return c;
  });
  return { ...brief, fields, checklist };
}

export function BriefEditor({
  brief,
  overrides,
  onOverride,
  onHoverPoint,
  style,
}: {
  brief: Brief;
  overrides: Overrides;
  onOverride: (key: string, value: string) => void;
  onHoverPoint: (id: string | null) => void;
  style?: React.CSSProperties;
}) {
  const merged = applyOverrides(brief, overrides);
  const markdown = renderBriefMarkdown(merged, GROUPS);

  return (
    <Panel
      title="Draft brief"
      printable
      sheet
      className="enter"
      style={style}
      aside={
        <>
          <CopyButton text={markdown} label="Copy as Markdown" />
          <Button onClick={() => window.print()}>Print</Button>
        </>
      }
    >
      <p className="text-[15px] leading-7">{merged.summary}</p>
      {GROUPS.map((g) => {
        const fields = merged.fields.filter((f) => f.group === g.id);
        if (!fields.length) return null;
        return (
          <div key={g.id} className="mt-6">
            <SheetHeading>{g.label}</SheetHeading>
            <dl>
              {fields.map((f) => (
                <FieldRow key={f.key} field={f} original={brief.fields.find((x) => x.key === f.key)!} override={overrides[f.key] ?? ""} onOverride={onOverride} onHoverPoint={onHoverPoint} />
              ))}
            </dl>
          </div>
        );
      })}
      {merged.excluded.length ? (
        <div className="mt-6">
          <SheetHeading>Excluded by the client</SheetHeading>
          <ul className="text-sm">
            {merged.excluded.map((x) => (
              <li key={x.pointId} className="py-1.5 border-b border-line last:border-0" onMouseEnter={() => onHoverPoint(x.pointId)} onMouseLeave={() => onHoverPoint(null)}>
                {x.label} <span className="text-muted">(&ldquo;{x.quote}&rdquo;)</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-6">
        <SheetHeading>Deliverables checklist</SheetHeading>
        <ul className="text-sm">
          {merged.checklist.map((c) => (
            <li key={c.id} className="py-1.5 flex items-start gap-2.5 border-b border-line last:border-0" onMouseEnter={() => onHoverPoint(c.pointId)} onMouseLeave={() => onHoverPoint(null)}>
              <span
                className={`mt-[3px] inline-flex w-[15px] h-[15px] shrink-0 items-center justify-center border rounded-[4px] ${
                  c.status === "confirmed" ? "bg-ink border-ink text-white" : "border-line-strong bg-white"
                }`}
                aria-hidden
              >
                {c.status === "confirmed" ? <Check /> : null}
              </span>
              <span className={c.status === "tbc" ? "text-muted" : ""}>{c.text}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-6 pt-3 border-t border-line text-xs text-muted">
        Fields marked &ldquo;{TBC}&rdquo; were not stated by the client. Type an answer only once the client has given it.
      </p>
    </Panel>
  );
}

function SheetHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted border-b border-ink pb-1.5 mb-1">{children}</h3>;
}

function FieldRow({
  field: f,
  original,
  override,
  onOverride,
  onHoverPoint,
}: {
  field: BriefField;
  original: BriefField;
  override: string;
  onOverride: (key: string, value: string) => void;
  onHoverPoint: (id: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const userSet = !!override.trim();
  return (
    <div
      className="grid grid-cols-[minmax(140px,36%)_1fr] gap-x-4 py-2 border-b border-line last:border-0 text-sm"
      onMouseEnter={() => onHoverPoint(f.pointId)}
      onMouseLeave={() => onHoverPoint(null)}
    >
      <dt className="text-muted">{f.label}</dt>
      <dd className="min-w-0">
        {original.tbc ? (
          editing ? (
            <input
              autoFocus
              value={override}
              onChange={(e) => onOverride(f.key, e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => e.key === "Enter" && setEditing(false)}
              placeholder="client's answer"
              className="w-full h-7 border border-accent rounded-sm px-2 text-sm bg-white"
            />
          ) : (
            <button type="button" className="text-left w-full group rounded-sm" onClick={() => setEditing(true)} title="Click to enter the client's answer">
              {userSet ? (
                <>
                  <span>{override}</span> <Tag label="user">entered by you</Tag>
                </>
              ) : (
                <span className="text-muted">
                  {TBC}
                  <span className="no-print text-accent-strong opacity-0 group-hover:opacity-100 ml-2 text-xs">edit</span>
                </span>
              )}
              {original.note ? <span className="block text-xs text-muted">{original.note}</span> : null}
            </button>
          )
        ) : (
          <span title={f.quote ? `Client wrote: "${f.quote}"` : undefined} className="cursor-help">
            {f.value}
            {f.note ? <span className="block text-xs text-muted">{f.note}</span> : null}
          </span>
        )}
      </dd>
    </div>
  );
}
