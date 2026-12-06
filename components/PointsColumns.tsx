"use client";

import { useEffect, useRef, useState } from "react";
import { entriesFor, entryByKey, resolveSpan } from "@/lib/engine/review";
import type { Label, Point, ProjectType } from "@/lib/engine/types";
import { Button, Quote, Tag } from "./ui";

const BLOCK_TEXT: Record<string, string> = { quote: "blocks the quote", start: "blocks the start", launch: "blocks launch", nice: "good to settle" };

export interface AddPointInput {
  key: string;
  value: string;
  quote: string;
  label: "confirmed" | "unclear";
}

export function PointsColumns({
  text,
  projectType,
  points,
  activeId,
  highlightId,
  leavingIds,
  onSelect,
  onHover,
  onRelabel,
  onDelete,
  onAdd,
}: {
  text: string;
  projectType: ProjectType;
  points: Point[];
  /** The clicked point: its card scrolls into view. */
  activeId: string | null;
  /** The clicked or hovered point: its card gets the accent ring. */
  highlightId: string | null;
  /** Points animating out before they are removed or moved. */
  leavingIds: Set<string>;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onRelabel: (id: string, label: "confirmed" | "unclear") => void;
  onDelete: (id: string) => void;
  onAdd: (p: AddPointInput) => void;
}) {
  const [adding, setAdding] = useState<{ key: string } | null>(null);
  const cols: { label: Label; title: string; hint: string }[] = [
    { label: "confirmed", title: "Confirmed", hint: "Stated with a specific value. These build the brief." },
    { label: "unclear", title: "Unclear", hint: "Mentioned, but vague or hedged. Each becomes a question." },
    { label: "missing", title: "Missing", hint: "Not mentioned at all. From the Decision Map for this project type." },
  ];

  return (
    <div className="no-print grid gap-3 md:grid-cols-3">
      {cols.map((c, i) => {
        const list = points.filter((p) => p.label === c.label);
        return (
          <section key={c.label} className="enter border border-line rounded-md bg-white flex flex-col min-h-[200px]" style={{ "--i": i + 1 } as React.CSSProperties}>
            <header className="px-3 h-10 border-b border-line flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Tag label={c.label}>{c.title}</Tag>
                <span key={list.length} className="text-muted font-medium tnum pop">
                  {list.length}
                </span>
              </h2>
              {c.label === "confirmed" ? (
                <Button variant="quiet" onClick={() => setAdding({ key: entriesFor(projectType)[0].key })}>
                  + Add
                </Button>
              ) : null}
            </header>
            <p className="px-3 pt-2 text-xs text-muted">{c.hint}</p>
            <ul className="p-2 flex flex-col gap-2">
              {list.length === 0 ? <li className="text-sm text-muted px-1 py-2">None.</li> : null}
              {list.map((p) => (
                <PointCard
                  key={p.id}
                  point={p}
                  active={activeId === p.id}
                  highlighted={highlightId === p.id}
                  leaving={leavingIds.has(p.id)}
                  onSelect={onSelect}
                  onHover={onHover}
                  onRelabel={onRelabel}
                  onDelete={onDelete}
                  onAnswer={(key) => setAdding({ key })}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {adding ? (
        <AddPointForm
          text={text}
          projectType={projectType}
          initialKey={adding.key}
          onCancel={() => setAdding(null)}
          onSubmit={(p) => {
            onAdd(p);
            setAdding(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PointCard({
  point: p,
  active,
  highlighted,
  leaving,
  onSelect,
  onHover,
  onRelabel,
  onDelete,
  onAnswer,
}: {
  point: Point;
  active: boolean;
  highlighted: boolean;
  leaving: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onRelabel: (id: string, label: "confirmed" | "unclear") => void;
  onDelete: (id: string) => void;
  onAnswer: (key: string) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  const entry = entryByKey(p.key);
  const interactive = p.label !== "missing";
  return (
    <li
      ref={ref}
      data-card
      className={`enter border rounded-sm px-3 py-2.5 text-sm bg-white ${leaving ? "leave" : ""} ${
        highlighted ? "card-active bg-accent-bg" : "border-line hover:border-line-strong"
      } ${interactive ? "cursor-pointer" : ""}`}
      onClick={() => interactive && onSelect(active ? null : p.id)}
      onMouseEnter={() => interactive && onHover(p.id)}
      onMouseLeave={() => interactive && onHover(null)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-5">{p.title}</p>
          {entry ? <p className="text-xs text-muted">{entry.label}</p> : null}
        </div>
        <span className="text-[11px] text-muted text-right shrink-0 max-w-[38%] leading-4 pt-0.5">{BLOCK_TEXT[p.blocks]}</span>
      </div>
      {p.label !== "missing" && p.value && p.value !== p.quote ? <p className="mt-1.5">{p.value}</p> : null}
      {p.quote ? (
        <p className="mt-1.5">
          <Quote>{p.quote}</Quote>
          {p.match === "user" ? <Tag label="user" className="ml-1">by you</Tag> : p.match === "fuzzy" ? <span className="ml-1 text-[11px] text-muted">(near match)</span> : null}
        </p>
      ) : null}
      <p className="mt-1.5 text-xs text-muted leading-5">{p.reason}</p>
      <div className="mt-2 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
        {p.label === "unclear" ? (
          <Button variant="danger" onClick={() => onRelabel(p.id, "confirmed")} title="Mark as Confirmed. Do this only if you have checked it with the client.">
            Mark Confirmed
          </Button>
        ) : null}
        {p.label === "confirmed" ? (
          <Button variant="danger" onClick={() => onRelabel(p.id, "unclear")}>
            Mark Unclear
          </Button>
        ) : null}
        {p.label === "missing" && p.key ? (
          <Button variant="danger" onClick={() => onAnswer(p.key!)}>
            Add from request
          </Button>
        ) : (
          <Button variant="danger" onClick={() => onDelete(p.id)}>
            Delete
          </Button>
        )}
      </div>
    </li>
  );
}

const FIELD = "mt-1 block w-full h-8 border border-line rounded-sm bg-white px-2 text-sm text-ink hover:border-line-strong";

function AddPointForm({
  text,
  projectType,
  initialKey,
  onCancel,
  onSubmit,
}: {
  text: string;
  projectType: ProjectType;
  initialKey: string;
  onCancel: () => void;
  onSubmit: (p: AddPointInput) => void;
}) {
  const [key, setKey] = useState(initialKey);
  const [value, setValue] = useState("");
  const [quote, setQuote] = useState("");
  const [label, setLabel] = useState<"confirmed" | "unclear">("confirmed");
  const resolved = quote.trim() ? resolveSpan(quote, text) : null;
  const ok = !!resolved && value.trim().length > 0;

  return (
    <div className="enter md:col-span-3 border border-accent rounded-md bg-accent-bg p-4">
      <p className="text-sm font-semibold">Add a point</p>
      <p className="text-xs text-muted mt-0.5">
        A point needs the client&rsquo;s exact words. The quote must appear in the request; the tool will not accept a paraphrase.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.5fr_auto]">
        <label className="text-xs text-muted">
          Decision
          <select value={key} onChange={(e) => setKey(e.target.value)} className={FIELD}>
            {entriesFor(projectType).map((e) => (
              <option key={e.key} value={e.key}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Value
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. ₹15,000 fixed" className={FIELD} />
        </label>
        <label className="text-xs text-muted">
          Quote from the request
          <input value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="paste the client's words" className={FIELD} />
        </label>
        <label className="text-xs text-muted">
          Label
          <select value={label} onChange={(e) => setLabel(e.target.value as "confirmed" | "unclear")} className={FIELD}>
            <option value="confirmed">Confirmed</option>
            <option value="unclear">Unclear</option>
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs">
        {quote.trim() ? (
          resolved ? (
            <span className="text-ok">Quote found in the request{resolved.method === "fuzzy" ? " (near match; the exact words will be used)" : ""}.</span>
          ) : (
            <span className="text-accent-strong">Those words are not in the request.</span>
          )
        ) : (
          <span className="text-muted">Tip: select the words in the request pane and paste them here.</span>
        )}
      </p>
      <div className="mt-3 flex gap-2">
        <Button variant="primary" disabled={!ok} onClick={() => onSubmit({ key, value: value.trim(), quote: quote.trim(), label })}>
          Add point
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
