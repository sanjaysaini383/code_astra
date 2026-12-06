/** Stage 5a: Missing is a diff against the Decision Map, not an opinion. */
import { LIST_KEYS, entriesFor } from "./knowledge";
import type { Point, ProjectType } from "./types";

export function computeMissing(points: Point[], projectType: ProjectType, idGen: () => string): Point[] {
  const covered = new Set<string>();
  for (const p of points) {
    if (!p.key) continue;
    if (p.meta?.exclusion && LIST_KEYS.has(p.key)) continue; // "no blog" does not settle the feature list
    covered.add(p.key);
  }
  const out: Point[] = [];
  for (const e of entriesFor(projectType)) {
    if (covered.has(e.key)) continue;
    out.push({
      id: idGen(),
      label: "missing",
      key: e.key,
      title: e.label,
      value: null,
      quote: null,
      span: null,
      match: "none",
      reason: e.reason,
      blocks: e.blocks,
      source: "map",
      question: e.question,
    });
  }
  return out;
}
