"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recompute, resolveSpan, entryByKey } from "@/lib/engine/review";
import type { Point, ProjectType, ReviewMeta, ReviewResult } from "@/lib/engine/types";
import { BriefEditor, type Overrides } from "./BriefEditor";
import { PasteScreen } from "./PasteScreen";
import { PointsColumns, type AddPointInput } from "./PointsColumns";
import { QuestionsPanel } from "./QuestionsPanel";
import { RequestPane } from "./RequestPane";
import { Button, Tag } from "./ui";

const STORAGE_KEY = "briefready:v1";
const MAX_CHARS = 6000;

interface ApiMeta extends ReviewMeta {
  modelError?: string | null;
  modelMs?: number;
  modelAvailable?: boolean;
}
interface Saved {
  text: string;
  projectType: ProjectType;
  result: (ReviewResult & { meta: ApiMeta }) | null;
  points: Point[];
  overrides: Overrides;
  savedAt: string;
}

export function BriefReadyApp() {
  const [text, setText] = useState("");
  const [projectType, setProjectType] = useState<ProjectType>("website");
  const [result, setResult] = useState<(ReviewResult & { meta: ApiMeta }) | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const restored = useRef(false);
  const userIds = useRef(0);

  // Restore the last draft from this browser.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Saved;
        setText(s.text ?? "");
        setProjectType(s.projectType ?? "website");
        setResult(s.result ?? null);
        setPoints(s.points ?? []);
        setOverrides(s.overrides ?? {});
        setSavedAt(s.savedAt ?? null);
      }
    } catch {
      /* ignore a corrupt draft */
    }
    restored.current = true;
  }, []);

  // Autosave.
  useEffect(() => {
    if (!restored.current) return;
    const t = setTimeout(() => {
      const savedAtNow = new Date().toISOString();
      const s: Saved = { text, projectType, result, points, overrides, savedAt: savedAtNow };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
        if (result) setSavedAt(savedAtNow);
      } catch {
        /* storage full or blocked */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [text, projectType, result, points, overrides]);

  // Stages 5 and 6 re-run in the browser after every edit.
  const derived = useMemo(() => (result ? recompute(text, points, { projectType }, result) : null), [result, text, points, projectType]);

  const runReview = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, projectType }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setResult(json);
      setPoints(json.points);
      setOverrides({});
      setActiveId(null);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }, [text, projectType]);

  const relabel = (id: string, label: "confirmed" | "unclear") =>
    setPoints((ps) => ps.map((p) => (p.id === id ? { ...p, label, match: "user", source: "user", reason: label === "confirmed" ? "Marked Confirmed by you" : "Marked Unclear by you" } : p)));
  const remove = (id: string) => setPoints((ps) => ps.filter((p) => p.id !== id));
  const add = (input: AddPointInput) => {
    const r = resolveSpan(input.quote, text);
    if (!r) return;
    const entry = entryByKey(input.key);
    const p: Point = {
      id: `u${++userIds.current}-${Date.now().toString(36)}`,
      label: input.label,
      key: input.key,
      title: entry?.label ?? input.key,
      value: input.value,
      quote: text.slice(r.span.start, r.span.end),
      span: r.span,
      match: "user",
      reason: "Added by you from the client's words",
      blocks: entry?.blocks ?? "nice",
      source: "user",
    };
    setPoints((ps) => [...ps.filter((x) => x.label !== "missing"), p]);
  };
  const clearAll = () => {
    if (!window.confirm("Clear the request, the draft and the saved copy in this browser?")) return;
    setText("");
    setResult(null);
    setPoints([]);
    setOverrides({});
    setActiveId(null);
    setSavedAt(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  if (!result || !derived) {
    return (
      <PasteScreen
        text={text}
        projectType={projectType}
        maxChars={MAX_CHARS}
        busy={busy}
        error={error}
        onText={setText}
        onType={setProjectType}
        onReview={runReview}
      />
    );
  }

  const meta = result.meta;
  const counts = { confirmed: 0, unclear: 0, missing: 0 };
  for (const p of derived.points) counts[p.label]++;
  const highlightId = hoverId ?? activeId;

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-4">
      <div className="no-print flex flex-wrap items-center gap-2 mb-3">
        <Button onClick={() => setResult(null)}>Edit request</Button>
        <Button onClick={runReview} disabled={busy}>
          {busy ? "Reviewing" : "Review again"}
        </Button>
        <Button variant="quiet" onClick={clearAll}>
          Clear everything
        </Button>
        <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted">
          <Tag label="confirmed">{counts.confirmed} confirmed</Tag>
          <Tag label="unclear">{counts.unclear} unclear</Tag>
          <Tag label="missing">{counts.missing} missing</Tag>
          {savedAt ? <span>Saved in this browser.</span> : null}
        </span>
      </div>

      <ModeBanner meta={meta} />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-3">
          <RequestPane text={text} points={derived.points} activeId={highlightId} onSelect={setActiveId} meta={meta} />
          <QuestionsPanel questions={derived.questions} language={meta.language} onHoverPoint={setHoverId} />
        </div>
        <div className="flex flex-col gap-3">
          <PointsColumns
            text={text}
            projectType={projectType}
            points={derived.points}
            activeId={highlightId}
            onSelect={setActiveId}
            onRelabel={relabel}
            onDelete={remove}
            onAdd={add}
          />
          <BriefEditor brief={derived.brief} overrides={overrides} onOverride={(k, v) => setOverrides((o) => ({ ...o, [k]: v }))} onHoverPoint={setHoverId} />
        </div>
      </div>

      <details className="no-print mt-4 text-xs text-muted">
        <summary className="cursor-pointer">Gate log: what the engine dropped, downgraded or merged ({meta.gateLog.length})</summary>
        <ul className="mt-1 ml-4 list-disc">
          {meta.gateLog.length === 0 ? <li>Nothing was dropped or downgraded.</li> : null}
          {meta.gateLog.map((l, i) => (
            <li key={i}>
              <strong className="text-ink">{l.outcome}</strong> {l.candidate}: {l.reason}
            </li>
          ))}
        </ul>
        <p className="mt-1">
          Engine {meta.engineVersion}, Decision Map {meta.decisionMapVersion}, lexicon {meta.lexiconVersion}. Review took {meta.ms} ms
          {meta.modelMs ? ` plus ${meta.modelMs} ms for the model` : ""}.
        </p>
      </details>
    </div>
  );
}

function ModeBanner({ meta }: { meta: ApiMeta }) {
  if (meta.mode === "model") {
    return (
      <p className="no-print mb-3 text-xs text-muted">
        AI-assisted draft using {meta.model}. The model only proposed candidates; every point above passed the provenance and specificity gates
        {meta.drops || meta.downgrades ? ` (${meta.drops} dropped, ${meta.downgrades} downgraded)` : ""}. Check before you send.
      </p>
    );
  }
  return (
    <p className="no-print mb-3 text-xs text-ink border border-line bg-paper rounded-sm px-2 py-1.5">
      <strong>Code-only mode.</strong>{" "}
      {meta.modelError
        ? `The model call failed (${meta.modelError}); this draft comes from the rule-based extractor alone.`
        : meta.modelAvailable === false
          ? "No model key is configured on this deployment; this draft comes from the rule-based extractor alone. It still never invents a fact."
          : "This draft comes from the rule-based extractor alone."}
    </p>
  );
}
