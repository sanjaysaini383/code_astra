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
/** How long a card animates out before the state actually changes. */
const LEAVE_MS = 180;

interface ApiMeta extends ReviewMeta {
  modelError?: string | null;
  modelMs?: number;
  modelAvailable?: boolean;
  /** "busy" when the shared per-minute model budget was spent and the review ran code-only. */
  modelSkipped?: "busy" | null;
}
interface Saved {
  text: string;
  projectType: ProjectType;
  result: (ReviewResult & { meta: ApiMeta }) | null;
  points: Point[];
  overrides: Overrides;
  savedAt: string;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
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
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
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
      setHoverId(null);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }, [text, projectType]);

  /** Let the card animate out, then apply the change. The engine state changes only once. */
  const afterLeave = useCallback((id: string, apply: () => void) => {
    if (reducedMotion()) {
      apply();
      return;
    }
    setLeaving((s) => new Set(s).add(id));
    setTimeout(() => {
      apply();
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }, LEAVE_MS);
  }, []);

  const relabel = (id: string, label: "confirmed" | "unclear") =>
    afterLeave(id, () => {
      setPoints((ps) => ps.map((p) => (p.id === id ? { ...p, label, match: "user", source: "user", reason: label === "confirmed" ? "Marked Confirmed by you" : "Marked Unclear by you" } : p)));
      setActiveId(null);
      setHoverId(null);
    });
  const remove = (id: string) =>
    afterLeave(id, () => {
      setPoints((ps) => ps.filter((p) => p.id !== id));
      setActiveId((a) => (a === id ? null : a));
      setHoverId((h) => (h === id ? null : h));
    });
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
    setHoverId(null);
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
      <div className="no-print enter flex flex-wrap items-center gap-2 mb-3">
        <Button onClick={() => setResult(null)}>Edit request</Button>
        <Button onClick={runReview} disabled={busy}>
          {busy ? "Reviewing" : "Review again"}
        </Button>
        <Button variant="quiet" onClick={clearAll}>
          Clear everything
        </Button>
        <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted">
          <CountTag label="confirmed" n={counts.confirmed} />
          <CountTag label="unclear" n={counts.unclear} />
          <CountTag label="missing" n={counts.missing} />
          {savedAt ? <span>Saved in this browser.</span> : null}
        </span>
      </div>

      <ModeBanner meta={meta} />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-3">
          <RequestPane text={text} points={derived.points} activeId={highlightId} onSelect={setActiveId} onHover={setHoverId} meta={meta} style={{ "--i": 0 } as React.CSSProperties} />
          <QuestionsPanel questions={derived.questions} language={meta.language} onHoverPoint={setHoverId} style={{ "--i": 4 } as React.CSSProperties} />
        </div>
        <div className="flex flex-col gap-3">
          <PointsColumns
            text={text}
            projectType={projectType}
            points={derived.points}
            activeId={activeId}
            highlightId={highlightId}
            leavingIds={leaving}
            onSelect={setActiveId}
            onHover={setHoverId}
            onRelabel={relabel}
            onDelete={remove}
            onAdd={add}
          />
          <BriefEditor
            brief={derived.brief}
            overrides={overrides}
            onOverride={(k, v) => setOverrides((o) => ({ ...o, [k]: v }))}
            onHoverPoint={setHoverId}
            style={{ "--i": 4 } as React.CSSProperties}
          />
        </div>
      </div>

      <details className="no-print mt-5 text-xs text-muted">
        <summary className="cursor-pointer hover:text-ink">Gate log: what the engine dropped, downgraded or merged ({meta.gateLog.length})</summary>
        <ul className="mt-2 ml-4 list-disc leading-5">
          {meta.gateLog.length === 0 ? <li>Nothing was dropped or downgraded.</li> : null}
          {meta.gateLog.map((l, i) => (
            <li key={i}>
              <strong className="text-ink">{l.outcome}</strong> {l.candidate}: {l.reason}
            </li>
          ))}
        </ul>
        <p className="mt-2 tnum">
          Engine {meta.engineVersion}, Decision Map {meta.decisionMapVersion}, lexicon {meta.lexiconVersion}. Review took {meta.ms} ms
          {meta.modelMs ? ` plus ${meta.modelMs} ms for the model` : ""}.
        </p>
      </details>
    </div>
  );
}

/** A count badge whose number pops when it changes. */
function CountTag({ label, n }: { label: "confirmed" | "unclear" | "missing"; n: number }) {
  return (
    <Tag label={label}>
      <span key={n} className="inline-block pop">
        {n}
      </span>{" "}
      {label}
    </Tag>
  );
}

function ModeBanner({ meta }: { meta: ApiMeta }) {
  if (meta.mode === "model") {
    return (
      <p className="no-print enter mb-3 text-xs text-muted" style={{ "--i": 1 } as React.CSSProperties}>
        AI-assisted draft using {meta.model}. The model only proposed candidates; every point above passed the provenance, specificity and commitment gates
        {meta.drops || meta.downgrades ? ` (${meta.drops} dropped, ${meta.downgrades} downgraded)` : ""}. Check before you send.
      </p>
    );
  }
  return (
    <p className="no-print enter mb-3 text-xs text-ink border border-line bg-stone rounded-sm px-2.5 py-2" style={{ "--i": 1 } as React.CSSProperties}>
      <strong>Code-only mode.</strong>{" "}
      {meta.modelSkipped === "busy"
        ? "The model is busy (the shared per-minute limit on this deployment is used up), so this draft comes from the rule-based extractor alone. Review again in a minute for the AI-assisted draft."
        : meta.modelError
          ? /429|rate limit|RESOURCE_EXHAUSTED/i.test(meta.modelError)
            ? "The model provider rate-limited this call, so this draft comes from the rule-based extractor alone. Review again in a minute."
            : `The model call failed (${meta.modelError}); this draft comes from the rule-based extractor alone.`
        : meta.modelAvailable === false
          ? "No model key is configured on this deployment; this draft comes from the rule-based extractor alone. It still never invents a fact."
          : "This draft comes from the rule-based extractor alone."}
    </p>
  );
}
