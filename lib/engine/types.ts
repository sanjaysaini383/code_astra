/**
 * BriefReady engine types.
 * Every Confirmed or Unclear point carries a verbatim quote and a character span into the ORIGINAL request text.
 */

export type Label = "confirmed" | "unclear" | "missing";
export type Blocks = "quote" | "start" | "launch" | "nice";
export type Source = "model" | "lexicon" | "map" | "user";
export type MatchMethod = "exact" | "normalised" | "fuzzy" | "user" | "none";
export type ProjectType = "website" | "webapp" | "mobile" | "brand" | "content" | "other";
export type Language = "en" | "hi" | "hinglish";
export type Channel = "whatsapp" | "email" | "markdown";

export interface Span {
  start: number;
  end: number;
}

export interface OffsetEntry {
  token: string;
  kind: "email" | "phone" | "name" | "url";
  maskedStart: number;
  maskedEnd: number;
  originalStart: number;
  originalEnd: number;
  original: string;
}

export interface MaskResult {
  masked: string;
  table: OffsetEntry[];
}

export type Qualifier = "around" | "max" | "fixed" | "none";

export interface PointMeta {
  amount?: number;
  currency?: "INR" | "USD" | "EUR" | "GBP" | "unknown";
  qualifier?: Qualifier;
  date?: string; // ISO date when resolved
  relative?: boolean;
  exclusion?: boolean;
  vagueTerm?: string;
  category?: string;
  optional?: boolean;
}

export interface Point {
  id: string;
  label: Label;
  key: string | null;
  title: string;
  value: string | null;
  quote: string | null;
  span: Span | null;
  match: MatchMethod;
  reason: string;
  blocks: Blocks;
  source: Source;
  meta?: PointMeta;
  question?: string;
}

/** What the model (or the code extractor) proposes before the gates. */
export interface Candidate {
  key: string | null;
  title: string;
  value: string | null;
  quote: string;
  label: "confirmed" | "unclear";
  reason?: string;
  exclusion?: boolean;
  meta?: PointMeta;
  source: Source;
}

export interface DecisionMapEntry {
  key: string;
  group: "scope" | "content" | "design" | "timeline_budget" | "delivery_done" | "ownership_after";
  label: string;
  projectTypes: ProjectType[];
  blocks: Blocks;
  reason: string;
  question: string;
  deliverable?: boolean;
  patterns: string[];
}

export interface LexiconEntry {
  term: string;
  language: Language | "any";
  category: "quality" | "speed" | "cost" | "quantity" | "undecided";
  key: string;
  reason: string;
  question: string;
}

export interface BriefField {
  key: string;
  group: DecisionMapEntry["group"];
  label: string;
  value: string | null;
  tbc: boolean;
  note: string | null;
  pointId: string | null;
  quote: string | null;
}

export interface ChecklistItem {
  id: string;
  text: string;
  status: "confirmed" | "tbc";
  pointId: string | null;
}

export interface Brief {
  summary: string;
  fields: BriefField[];
  excluded: { label: string; quote: string; pointId: string }[];
  checklist: ChecklistItem[];
}

export interface Question {
  id: string;
  key: string | null;
  blocks: Blocks;
  priority: number;
  pointIds: string[];
  text: Record<Channel, string>;
}

export interface GateLogEntry {
  candidate: string;
  outcome: "kept" | "downgraded" | "dropped" | "merged";
  reason: string;
}

export interface ReviewMeta {
  language: Language;
  projectType: ProjectType;
  maskedEntities: number;
  mode: "model" | "code-only";
  model: string | null;
  drops: number;
  downgrades: number;
  gateLog: GateLogEntry[];
  ms: number;
  engineVersion: string;
  lexiconVersion: string;
  decisionMapVersion: string;
}

export interface ReviewResult {
  points: Point[];
  brief: Brief;
  questions: Question[];
  meta: ReviewMeta;
}

export interface ReviewOptions {
  projectType?: ProjectType;
  language?: Language;
  /** Candidates proposed by a model, already in MASKED coordinates. Omit for code-only mode. */
  modelCandidates?: Candidate[] | null;
  modelName?: string | null;
}
