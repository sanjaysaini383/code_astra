/**
 * Stage 6: the brief is assembled by code from Confirmed points only.
 * Every other field prints "To be confirmed" (with the client's own hedged words as a note when there are any).
 */
import { LIST_KEYS, entriesFor } from "./knowledge";
import type { Brief, BriefField, ChecklistItem, Point, ProjectType } from "./types";

export const TBC = "To be confirmed";

const TYPE_LABEL: Record<ProjectType, string> = {
  website: "Website",
  webapp: "Web application",
  mobile: "Mobile app",
  brand: "Brand identity",
  content: "Content",
  other: "Project",
};

export function assembleBrief(points: Point[], projectType: ProjectType, idGen: () => string): Brief {
  const fields: BriefField[] = [];
  const excluded: Brief["excluded"] = [];
  for (const e of entriesFor(projectType)) {
    const confirmed = points.filter((p) => p.key === e.key && p.label === "confirmed" && !p.meta?.exclusion);
    const exclusions = points.filter((p) => p.key === e.key && p.label === "confirmed" && p.meta?.exclusion);
    const unclear = points.filter((p) => p.key === e.key && p.label === "unclear");
    for (const x of exclusions) excluded.push({ label: (x.value ?? x.title).replace(/^excluded:\s*/i, ""), quote: x.quote ?? "", pointId: x.id });

    if (confirmed.length) {
      const values = unique(confirmed.map((p) => p.value ?? p.quote ?? "")).filter(Boolean);
      const notes: string[] = [];
      if (unclear.length) notes.push(`Also to be confirmed: ${unclear.map((p) => `"${p.quote}"`).join(", ")}`);
      if (exclusions.length && LIST_KEYS.has(e.key)) notes.push(`Not needed: ${exclusions.map((x) => (x.value ?? "").replace(/^excluded:\s*/i, "")).join(", ")}`);
      fields.push({
        key: e.key,
        group: e.group,
        label: e.label,
        value: values.join("; "),
        tbc: false,
        note: notes.length ? notes.join(". ") : null,
        pointId: confirmed[0].id,
        quote: confirmed.map((p) => p.quote).filter(Boolean).join(" | "),
      });
      continue;
    }
    if (exclusions.length && !LIST_KEYS.has(e.key)) {
      fields.push({
        key: e.key,
        group: e.group,
        label: e.label,
        value: `Not needed (client: "${exclusions[0].quote}")`,
        tbc: false,
        note: null,
        pointId: exclusions[0].id,
        quote: exclusions[0].quote,
      });
      continue;
    }
    const noteParts: string[] = [];
    if (unclear.length) noteParts.push(`client wrote ${unclear.map((p) => `"${p.quote}"`).join(", ")}`);
    if (exclusions.length) noteParts.push(`not needed: ${exclusions.map((x) => (x.value ?? "").replace(/^excluded:\s*/i, "")).join(", ")}`);
    fields.push({
      key: e.key,
      group: e.group,
      label: e.label,
      value: null,
      tbc: true,
      note: noteParts.length ? noteParts.join("; ") : null,
      pointId: unclear[0]?.id ?? null,
      quote: unclear[0]?.quote ?? null,
    });
  }

  const summary = buildSummary(fields, projectType);
  const checklist = buildChecklist(points, fields, projectType, idGen);
  return { summary, fields, excluded, checklist };
}

function buildSummary(fields: BriefField[], projectType: ProjectType): string {
  const get = (k: string) => fields.find((f) => f.key === k);
  const parts: string[] = [];
  const business = get("business");
  parts.push(business && !business.tbc ? `${TYPE_LABEL[projectType]} for ${business.value}.` : `${TYPE_LABEL[projectType]}; business: ${TBC}.`);
  const pages = get("pages");
  if (pages) parts.push(pages.tbc ? `Pages: ${TBC}.` : `Pages: ${pages.value}.`);
  const features = get("features");
  if (features && !features.tbc) parts.push(`Features: ${features.value}.`);
  const launch = get("launch_date");
  if (launch) parts.push(launch.tbc ? `Launch: ${TBC}.` : `Launch: ${launch.value}.`);
  const budget = get("budget");
  if (budget) parts.push(budget.tbc ? `Budget: ${TBC}.` : `Budget: ${budget.value}.`);
  return parts.join(" ");
}

function buildChecklist(points: Point[], fields: BriefField[], projectType: ProjectType, idGen: () => string): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const pages = points.filter((p) => p.key === "pages" && p.label === "confirmed" && p.value && !/pages$/.test(p.value));
  for (const p of pages) {
    for (const name of (p.value ?? "").split(/,\s*/).filter(Boolean)) {
      items.push({ id: idGen(), text: `Page: ${capitalise(name)}`, status: "confirmed", pointId: p.id });
    }
  }
  const pageField = fields.find((f) => f.key === "pages");
  if (pageField && !pages.length) items.push({ id: idGen(), text: `Pages: ${TBC}`, status: "tbc", pointId: pageField.pointId });
  for (const p of points.filter((p) => p.key === "features" && p.label === "confirmed" && !p.meta?.exclusion)) {
    items.push({ id: idGen(), text: `Feature: ${p.value ?? p.title}`, status: "confirmed", pointId: p.id });
  }
  for (const p of points.filter((p) => p.key === "features" && p.label === "unclear" && p.meta?.optional)) {
    items.push({ id: idGen(), text: `Optional feature (${TBC}): ${p.value ?? p.title}`, status: "tbc", pointId: p.id });
  }
  for (const key of ["brand_deliverables", "content_deliverables", "app_platforms"]) {
    const f = fields.find((x) => x.key === key);
    if (!f) continue;
    items.push({ id: idGen(), text: `${f.label}: ${f.tbc ? TBC : f.value}`, status: f.tbc ? "tbc" : "confirmed", pointId: f.pointId });
  }
  const content = fields.filter((f) => f.key === "copy_owner" || f.key === "images_owner");
  for (const f of content) items.push({ id: idGen(), text: `${f.label}: ${f.tbc ? TBC : f.value}`, status: f.tbc ? "tbc" : "confirmed", pointId: f.pointId });
  const launch = fields.find((f) => f.key === "launch_date");
  if (launch) items.push({ id: idGen(), text: `Live by: ${launch.tbc ? TBC : launch.value}`, status: launch.tbc ? "tbc" : "confirmed", pointId: launch.pointId });
  const done = fields.find((f) => f.key === "acceptance");
  if (done) items.push({ id: idGen(), text: `Definition of done: ${done.tbc ? TBC : done.value}`, status: done.tbc ? "tbc" : "confirmed", pointId: done.pointId });
  void projectType;
  return items;
}

function unique<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Markdown rendering of the brief for copy and print. */
export function renderBriefMarkdown(brief: Brief, groups: { id: string; label: string }[]): string {
  const lines: string[] = ["# Project brief", "", brief.summary, ""];
  for (const g of groups) {
    const fs = brief.fields.filter((f) => f.group === g.id);
    if (!fs.length) continue;
    lines.push(`## ${g.label}`);
    for (const f of fs) {
      const val = f.tbc ? TBC : f.value;
      const note = f.note ? ` _(${f.note})_` : "";
      lines.push(`- **${f.label}:** ${val}${note}`);
    }
    lines.push("");
  }
  if (brief.excluded.length) {
    lines.push("## Excluded by the client");
    for (const x of brief.excluded) lines.push(`- ${x.label} ("${x.quote}")`);
    lines.push("");
  }
  lines.push("## Deliverables checklist");
  for (const c of brief.checklist) lines.push(`- [${c.status === "confirmed" ? "x" : " "}] ${c.text}`);
  lines.push("", "_Fields marked \"To be confirmed\" were not stated by the client. Nothing in this brief is assumed._");
  return lines.join("\n");
}
