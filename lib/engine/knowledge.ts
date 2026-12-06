/** Loads the versioned knowledge files: the Decision Map and the vague-term lexicon. */
import decisionMapJson from "../data/decision-map.json";
import lexiconJson from "../data/lexicon.json";
import type { DecisionMapEntry, LexiconEntry, ProjectType } from "./types";

export const DECISION_MAP_VERSION: string = decisionMapJson.version;
export const LEXICON_VERSION: string = lexiconJson.version;

export const GROUPS: { id: DecisionMapEntry["group"]; label: string }[] = decisionMapJson.groups as {
  id: DecisionMapEntry["group"];
  label: string;
}[];

export const DECISION_MAP: DecisionMapEntry[] = decisionMapJson.entries as DecisionMapEntry[];
export const LEXICON: LexiconEntry[] = lexiconJson.entries as LexiconEntry[];

const byKey = new Map(DECISION_MAP.map((e) => [e.key, e]));

export function entriesFor(projectType: ProjectType): DecisionMapEntry[] {
  const list = DECISION_MAP.filter((e) => e.projectTypes.includes(projectType));
  // keep group order as declared
  const order = new Map(GROUPS.map((g, i) => [g.id, i]));
  return list.sort((a, b) => (order.get(a.group) ?? 0) - (order.get(b.group) ?? 0));
}

export function entryByKey(key: string | null | undefined): DecisionMapEntry | undefined {
  return key ? byKey.get(key) : undefined;
}

export function groupLabel(id: DecisionMapEntry["group"]): string {
  return GROUPS.find((g) => g.id === id)?.label ?? id;
}

/** Keys that hold a list of deliverables; an exclusion of one item does not settle the whole list. */
export const LIST_KEYS = new Set(["pages", "features", "brand_deliverables", "content_deliverables"]);
