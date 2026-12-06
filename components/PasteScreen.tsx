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

  return (
    <div className="mx-auto max-w-[900px] px-4 sm:px-6 py-10">
      <h1 className="text-3xl font-bold tracking-tight">From client request to draft brief.</h1>
      <p className="mt-2 text-muted max-w-[640px]">
        Paste what the client sent. Every point in the draft is marked <strong className="text-ok">Confirmed</strong>,{" "}
        <strong className="text-unclear">Unclear</strong> or <strong className="text-ink">Missing</strong>, quoting the client&rsquo;s own
        words. Nothing is assumed on their behalf.
      </p>

      <div className="mt-8 border border-line rounded-md bg-white">
        <div className="flex flex-wrap items-center gap-2 px-3 h-10 border-b border-line">
          <label className="text-sm text-muted" htmlFor="project-type">
            Project type
          </label>
          <select
            id="project-type"
            value={projectType}
            onChange={(e) => onType(e.target.value as ProjectType)}
            className="h-7 border border-line rounded-sm bg-white px-2 text-sm"
          >
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <span className="ml-auto text-xs text-muted">
            {text.length.toLocaleString("en-IN")} / {maxChars.toLocaleString("en-IN")} characters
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
          className="w-full resize-y p-3 text-[15px] leading-6 outline-none rounded-b-md"
          spellCheck={false}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onReview} disabled={busy || !text.trim() || over}>
          {busy ? "Reviewing" : "Review request"}
        </Button>
        <span className="text-xs text-muted">Nothing is stored on a server. Drafts stay in this browser.</span>
      </div>
      {over ? <p className="mt-2 text-sm text-ink">The request is longer than the limit; trim it to {maxChars.toLocaleString("en-IN")} characters.</p> : null}
      {error ? <p className="mt-2 text-sm text-ink border border-ink rounded-sm px-2 py-1 inline-block">{error}</p> : null}

      <div className="mt-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Try a sample</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <Button
              key={s.id}
              onClick={() => {
                setTouched(false);
                onType(s.projectType);
                onText(s.text);
              }}
            >
              {s.label}
            </Button>
          ))}
        </div>
        {!touched && !text ? <p className="mt-2 text-xs text-muted">Samples are fictional; names and numbers in them are made up.</p> : null}
      </div>
    </div>
  );
}
