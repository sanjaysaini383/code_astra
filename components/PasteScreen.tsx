"use client";

import { useState } from "react";
import { SAMPLES } from "@/lib/samples";
import type { ProjectType } from "@/lib/engine/types";
import { Button } from "./ui";

const TYPES: { id: ProjectType; label: string }[] = [
  { id: "website", label: "Website" },
  { id: "webapp", label: "Web app" },
  { id: "mobile", label: "Mobile app" },
  { id: "brand", label: "Brand identity" },
  { id: "content", label: "Content" },
  { id: "other", label: "Other" },
];

export function PasteScreen({
  text,
  projectType,
  maxChars,
  busy,
  error,
  onText,
  onType,
  onReview,
}: {
  text: string;
  projectType: ProjectType;
  maxChars: number;
  busy: boolean;
  error: string | null;
  onText: (t: string) => void;
  onType: (t: ProjectType) => void;
  onReview: () => void;
}) {
  const [touched, setTouched] = useState(false);
  const over = text.length > maxChars;
  const selectedSample = SAMPLES.find((s) => s.text === text)?.id ?? null;

  return (
    <div className="mx-auto max-w-[820px] px-4 sm:px-6 pt-14 pb-10">
      <div className="enter">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Project brief review</p>
        <h1 className="mt-2 text-[34px] sm:text-[40px] font-bold tracking-tight leading-[1.1]">From client request to draft brief.</h1>
        <p className="mt-3 text-muted max-w-[600px] text-[16px] leading-7">
          Paste what the client sent. Every point comes back <strong className="text-ok font-semibold">Confirmed</strong>,{" "}
          <strong className="text-unclear font-semibold">Unclear</strong> or <strong className="text-ink font-semibold">Missing</strong>, quoting the
          client&rsquo;s own words. Nothing is assumed on their behalf.
        </p>
      </div>

      <div className="enter mt-9 border border-line rounded-md bg-white shadow-sheet" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="flex flex-wrap items-center gap-2 px-3 h-11 border-b border-line">
          <label className="text-sm text-muted" htmlFor="project-type">
            Project type
          </label>
          <select
            id="project-type"
            value={projectType}
            onChange={(e) => onType(e.target.value as ProjectType)}
            className="h-7 border border-line rounded-sm bg-white px-2 text-sm hover:border-line-strong"
          >
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <span className={`ml-auto text-xs tnum ${over ? "text-accent-strong font-semibold" : "text-muted"}`}>
            {text.length.toLocaleString("en-IN")} / {maxChars.toLocaleString("en-IN")}
          </span>
        </div>
        <textarea
          aria-label="Client request"
          value={text}
          onChange={(e) => {
            setTouched(true);
            onText(e.target.value);
          }}
          placeholder={"Paste the WhatsApp message, email or form reply here.\nEnglish, Hindi and Hinglish all work."}
          rows={11}
          className="w-full resize-y p-4 text-[15px] leading-7 outline-none rounded-b-md bg-white placeholder:text-faint"
          spellCheck={false}
        />
      </div>

      <div className="enter mt-4 flex flex-wrap items-center gap-3" style={{ "--i": 2 } as React.CSSProperties}>
        <Button variant="primary" className="h-9 px-4" onClick={onReview} disabled={busy || !text.trim() || over}>
          {busy ? "Reviewing" : "Review request"}
        </Button>
        <span className="text-xs text-muted">Nothing is stored on a server. Drafts stay in this browser.</span>
      </div>
      {over ? (
        <p className="mt-2 text-sm text-accent-strong">The request is longer than the limit; trim it to {maxChars.toLocaleString("en-IN")} characters.</p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-ink border border-accent-line bg-accent-bg rounded-sm px-2.5 py-1.5 inline-block">{error}</p> : null}

      <div className="enter mt-10" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Try a sample</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {SAMPLES.map((s) => {
            const active = s.id === selectedSample;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setTouched(false);
                  onType(s.projectType);
                  onText(s.text);
                }}
                aria-pressed={active}
                className={`h-7 px-2.5 text-[13px] rounded-md border active:scale-[0.99] ${
                  active ? "border-accent bg-accent-bg text-ink shadow-[inset_0_0_0_1px_var(--accent)]" : "border-line bg-white text-muted hover:text-ink hover:border-line-strong"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
        {!touched && !text ? <p className="mt-2 text-xs text-muted">Samples are fictional; names and numbers in them are made up.</p> : null}
      </div>
    </div>
  );
}
