/**
 * Stage 2b: deterministic parsers. Money, dates, URLs, page lists, negations, responsibilities,
 * business, platform, domain, revisions, payment terms, maintenance, named features and optional features.
 * All spans are offsets into the text that was passed in.
 */
import type { PointMeta, Qualifier, Span } from "./types";

export interface MoneyMatch {
  span: Span;
  amount: number;
  amountMax?: number;
  currency: NonNullable<PointMeta["currency"]>;
  qualifier: Qualifier;
  range: boolean;
  raw: string;
}

const MULT: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, hajar: 1e3,
  l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, lakhs_: 1e5,
  cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, million: 1e6,
};

const MONEY_RE =
  /(₹|rs\.?|inr|rupees?|rupaye|\$|usd|€|£)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d+))?\s*(k|l|lac|lacs|lakh|lakhs|hazaar|hazar|hajar|thousand|cr|crore|crores)?(?=[^a-z0-9]|$)/gi;
const BUDGET_WORDS = /budget|price|cost|pay|paying|charges?|quote|rate|fee|fees|paise|paisa|rupay|rupaye|kharch|kharcha|afford|spend|max|total/i;
const MONTH_AFTER = /^\s*(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const SKIP_AFTER = /^\s*(?:%|percent|pages?|page|revisions?|rounds?|days?|weeks?|months?|hours?|years?|people|users|members|items|products|screens?|sections?|languages?|photos?|images?|px|x\d)/i;
const SKIP_BEFORE = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*$/i;

export function parseMoney(text: string): MoneyMatch[] {
  const out: MoneyMatch[] = [];
  MONEY_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MONEY_RE.exec(text))) {
    const [raw, curBefore, intPart, decPart, suffix] = m;
    let start = m.index;
    let end = start + raw.length;
    const before = text.slice(Math.max(0, start - 40), start);
    const after = text.slice(end, end + 20);
    if (SKIP_AFTER.test(after) && !curBefore && !suffix) continue;
    if (MONTH_AFTER.test(after) || SKIP_BEFORE.test(before)) continue;
    // range: 15-20k, 15k-20k, 2 to 3k
    const rangeM = after.match(/^\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(k|l|lac|lakh|lakhs|hazaar|thousand|cr)?/i);
    if (/[/-]\d/.test(after.slice(0, 3)) && !suffix && !curBefore && /^\d{1,2}$/.test(intPart) && !rangeM?.[2]) continue; // a date like 20/12
    const curAfterM = after.match(/^\s*(inr|rs\.?|rupees?|rupaye|usd|dollars?|\/-)/i);
    const hasCurrency = !!curBefore || !!curAfterM || /\/-/.test(after.slice(0, 4));
    const budgetContext = hasCurrency || !!suffix || BUDGET_WORDS.test(before) || BUDGET_WORDS.test(after.slice(0, 12));
    if (!budgetContext) continue;
    const digits = parseFloat(intPart.replace(/,/g, "") + (decPart ? "." + decPart : ""));
    if (!isFinite(digits) || digits === 0) continue;
    if (!suffix && !hasCurrency && digits < 500 && !rangeM?.[2]) continue; // "2 pages", "3 rounds" style numbers
    const mult = suffix ? MULT[suffix.toLowerCase()] ?? 1 : 1;
    let amount = digits * mult;
    let amountMax: number | undefined;
    let range = false;
    if (rangeM) {
      range = true;
      const m2 = rangeM[2] ? MULT[rangeM[2].toLowerCase()] ?? 1 : mult;
      amountMax = parseFloat(rangeM[1]) * m2;
      if (!suffix && rangeM[2]) amount = digits * m2;
      end += rangeM[0].length;
      MONEY_RE.lastIndex = end; // do not read the upper bound again as a second amount
    }
    if (curAfterM) end += curAfterM[0].length;
    const plus = text.slice(end, end + 3).match(/^\s*\+/);
    if (plus) end += plus[0].length;
    let currency: MoneyMatch["currency"] = "unknown";
    const curToken = (curBefore ?? curAfterM?.[1] ?? "").toLowerCase();
    if (/₹|rs|inr|rupee|rupaye|\/-/.test(curToken) || /\/-/.test(after.slice(0, 4))) currency = "INR";
    else if (/\$|usd|dollar/.test(curToken)) currency = "USD";
    else if (/€/.test(curToken)) currency = "EUR";
    else if (/£/.test(curToken)) currency = "GBP";
    // qualifier
    let qualifier: Qualifier = "none";
    const qBefore = before.match(/(around|approx\.?|approximately|about|roughly|~|lagbhag|karib|kareeb|near about|nearly|almost|max\.?|maximum|upto|up to|under|within|not more than|at most|ceiling|limit(?:ed to)?|fixed|flat)\s*(?:of\s+|is\s+|:)?\s*$/i);
    const qAfter = text.slice(end, end + 25).match(/^\s*(?:is\s+)?(fixed|flat|max\.?|maximum|ceiling|negotiable|approx|ke aas ?paas|ke around|tak)/i);
    const q = (qBefore?.[1] ?? qAfter?.[1] ?? "").toLowerCase();
    if (/around|approx|about|roughly|~|lagbhag|karib|kareeb|near about|nearly|almost|aas|negotiable/.test(q)) qualifier = "around";
    else if (/max|upto|up to|under|within|not more|at most|ceiling|limit|tak/.test(q)) qualifier = "max";
    else if (/fixed|flat/.test(q)) qualifier = "fixed";
    if (plus && qualifier === "none") qualifier = "around";
    if (range && qualifier === "none") qualifier = "around";
    if (qBefore) start -= qBefore[0].length;
    if (qAfter) end += qAfter[0].length;
    // trim whitespace at edges
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    out.push({ span: { start, end }, amount, amountMax, currency, qualifier, range, raw: text.slice(start, end) });
  }
  return out;
}

export function moneyIsSpecific(m: MoneyMatch): { ok: boolean; reason: string } {
  if (m.currency === "unknown") return { ok: false, reason: "A number, but no currency is stated (₹? $?)" };
  if (m.range) return { ok: false, reason: "A range, not a figure; the ceiling and what it covers are unstated" };
  if (m.qualifier === "around") return { ok: false, reason: "Hedged (\"around\", \"approx\", \"+\"): is it fixed or a ceiling?" };
  return { ok: true, reason: m.qualifier === "max" ? "Currency and ceiling stated" : m.qualifier === "fixed" ? "Currency stated, fixed" : "Currency and figure stated" };
}

export function formatAmount(m: MoneyMatch): string {
  const sym = m.currency === "INR" ? "₹" : m.currency === "USD" ? "$" : m.currency === "EUR" ? "€" : m.currency === "GBP" ? "£" : "";
  const fmt = (n: number) => (m.currency === "INR" || m.currency === "unknown" ? n.toLocaleString("en-IN") : n.toLocaleString("en-US"));
  const base = m.amountMax ? `${sym}${fmt(m.amount)} to ${sym}${fmt(m.amountMax)}` : `${sym}${fmt(m.amount)}`;
  if (m.qualifier === "max") return `up to ${base}`;
  if (m.qualifier === "around") return `around ${base}`;
  if (m.qualifier === "fixed") return `${base} fixed`;
  return base;
}

// ---------------------------------------------------------------------------------------------
// Dates

export interface DateMatch {
  span: Span;
  iso: string | null;
  relative: boolean;
  raw: string;
  startDate: boolean;
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTH_INDEX: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const DATE_DM = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTHS})\\b\\.?(?:,?\\s*(\\d{4}))?`, "gi");
const DATE_MD = new RegExp(`\\b(${MONTHS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?`, "gi");
const DATE_NUM = /\b(\d{1,2})([/.\-])(\d{1,2})(?:\2(\d{2,4}))?\b/g;
const DATE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const RELATIVE_RE =
  /\b(day after tomorrow|tomorrow|today|tonight|this week|next week|this weekend|this month|next month|end of (?:the |this )?(?:week|month|year)|month end|within (?:a|an|one|two|three|four|\d+) (?:days?|weeks?|months?)|in (?:a|an|one|two|three|four|\d+) (?:days?|weeks?|months?)|(?:a|one|two|three|four|five|six|\d+)[\s-]*(?:days?|weeks?|months?)(?: time| max| se pehle| ke andar| mein| me)?|(?:by|before|till|until|around|near|on|se pehle)?\s*(?:diwali|deepavali|holi|christmas|new year|eid|navratri|durga puja|dussehra|pongal|onam|ganesh chaturthi|raksha bandhan|independence day|republic day)|kal|parso|agle hafte|agle mahine|agle week|is mahine|is hafte|is week|ek hafte|do hafte|ek mahine|do mahine|aaj|abhi|अगले हफ़्ते|अगले हफ्ते|अगले महीने|इस महीने|कल|परसों|दिवाली तक|दिवाली से पहले|होली तक)\b/gi;
const SEASON_RE = /\b(?:before|by|till|until|se pehle|tak)\s+(?:the\s+|our\s+|my\s+|this\s+|next\s+)?(?:new\s+|next\s+|coming\s+|upcoming\s+)?(?:session|admission season|admissions|wedding season|festive season|season|batch|academic year|opening|launch|event|exhibition|expo|sale|summer|winter|monsoon)(?:\s+(?:starts|begins|start|in\s+\w+))?\b/gi;
const MONTH_REL_RE = new RegExp(`\\b(?:by|before|till|until|around|within|in|tak|se pehle|end of|mid|early|late|start of|beginning of)\\s+(?:the\\s+)?(?:end of\\s+|mid[- ]?|early\\s+|late\\s+|start of\\s+)?(?:${MONTHS})(?:\\s+(?:end|start|beginning|middle|mid|ke end|tak|se pehle|ke pehle))?\\b`, "gi");
const HINGLISH_DUR_RE = /\b(?:\d+|ek|do|teen|char|paanch|panch)\s*(?:mahine|mahino|mahina|hafte|hafton|hafta|din|dino)\s*(?:me|mein|ke andar|tak|ke bheetar)?\b/gi;
const START_CONTEXT = /(?:start|starting|begin|from|kick ?off|call|meet|meeting|discuss|posted|today is)\s*(?:date|on|:)?\s*$/i;

function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function inferYear(day: number, month: number, year: number | undefined, now: Date): Date {
  let y = year ? (year < 100 ? 2000 + year : year) : now.getFullYear();
  let d = new Date(Date.UTC(y, month, day));
  if (!year) {
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    if (d.getTime() < today.getTime() - 86400000) {
      y += 1;
      d = new Date(Date.UTC(y, month, day));
    }
  }
  return d;
}

export function parseDates(text: string, now = new Date()): DateMatch[] {
  const out: DateMatch[] = [];
  const push = (start: number, end: number, iso: string | null, relative: boolean) => {
    while (end > start && /[.\s,]/.test(text[end - 1])) end--;
    if (out.some((o) => start < o.span.end && end > o.span.start)) return;
    const before = text.slice(Math.max(0, start - 30), start);
    out.push({ span: { start, end }, iso, relative, raw: text.slice(start, end), startDate: START_CONTEXT.test(before) });
  };
  let m: RegExpExecArray | null;
  DATE_ISO.lastIndex = 0;
  while ((m = DATE_ISO.exec(text))) push(m.index, m.index + m[0].length, `${m[1]}-${m[2]}-${m[3]}`, false);
  DATE_DM.lastIndex = 0;
  while ((m = DATE_DM.exec(text))) {
    const day = parseInt(m[1], 10);
    const mon = MONTH_INDEX[m[2].slice(0, 3).toLowerCase()];
    if (day < 1 || day > 31 || mon === undefined) continue;
    push(m.index, m.index + m[0].length, toISO(inferYear(day, mon, m[3] ? parseInt(m[3], 10) : undefined, now)), false);
  }
  DATE_MD.lastIndex = 0;
  while ((m = DATE_MD.exec(text))) {
    const mon = MONTH_INDEX[m[1].slice(0, 3).toLowerCase()];
    const day = parseInt(m[2], 10);
    if (day < 1 || day > 31 || mon === undefined) continue;
    push(m.index, m.index + m[0].length, toISO(inferYear(day, mon, m[3] ? parseInt(m[3], 10) : undefined, now)), false);
  }
  DATE_NUM.lastIndex = 0;
  while ((m = DATE_NUM.exec(text))) {
    if (m[2] !== "/" && !m[4]) continue; // "3-4 pages" and "2.5" are not dates
    const a = parseInt(m[1], 10);
    const b = parseInt(m[3], 10);
    if (!m[4] && (a > 31 || b > 12)) continue;
    if (a < 1 || a > 31 || b < 1 || b > 12) continue;
    push(m.index, m.index + m[0].length, toISO(inferYear(a, b - 1, m[4] ? parseInt(m[4], 10) : undefined, now)), false);
  }
  RELATIVE_RE.lastIndex = 0;
  while ((m = RELATIVE_RE.exec(text))) {
    const raw = m[0].trim();
    const start = m.index + m[0].indexOf(raw);
    const lower = raw.toLowerCase();
    let iso: string | null = null;
    const base = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const addDays = (n: number) => toISO(new Date(base.getTime() + n * 86400000));
    const num = (s: string) => ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 })[s] ?? parseInt(s, 10);
    let mm: RegExpMatchArray | null;
    if (lower === "tomorrow") iso = addDays(1);
    else if (lower === "day after tomorrow") iso = addDays(2);
    else if (lower === "today" || lower === "tonight" || lower === "aaj" || lower === "abhi") iso = addDays(0);
    else if (lower === "next week" || lower === "agle hafte" || lower === "agle week") iso = addDays(7);
    else if (lower === "next month" || lower === "agle mahine") iso = addDays(30);
    else if ((mm = lower.match(/^(?:within|in)?\s*(a|an|one|two|three|four|five|six|\d+)[\s-]*(day|week|month)/))) {
      const n = num(mm[1]);
      iso = addDays(n * (mm[2] === "day" ? 1 : mm[2] === "week" ? 7 : 30));
    } else if (/end of (?:the |this )?month|month end/.test(lower)) {
      iso = toISO(new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0)));
    } else if (/end of (?:the |this )?week/.test(lower)) {
      iso = addDays(7 - ((base.getUTCDay() + 6) % 7) - 1);
    }
    push(start, start + raw.length, iso, true);
  }
  SEASON_RE.lastIndex = 0;
  while ((m = SEASON_RE.exec(text))) {
    // "before our opening on 20 Dec": the absolute date wins, the season phrase is just context
    const sb = sentenceBounds(text, m.index);
    if (out.some((o) => !o.relative && o.span.start >= sb.start && o.span.end <= sb.end)) continue;
    push(m.index, m.index + m[0].length, null, true);
  }
  MONTH_REL_RE.lastIndex = 0;
  while ((m = MONTH_REL_RE.exec(text))) push(m.index, m.index + m[0].length, null, true);
  HINGLISH_DUR_RE.lastIndex = 0;
  while ((m = HINGLISH_DUR_RE.exec(text))) push(m.index, m.index + m[0].length, null, true);
  return out.sort((a, b) => a.span.start - b.span.start);
}

// Which decision does a date belong to? "We'll send photos by 20 Dec" is a content deadline, not a launch date.
const CONTENT_NOUNS_RE = /\b(?:photos?|photographs?|pics|images?|logo|menu|text|content|copy|material|details|descriptions?|everything|sab kuch|sab|matter|write-?ups?|assets)\b/i;
const GIVE_RE = /\b(?:send|sending|give|giving|share|sharing|provide|providing|reach(?:es)? you|hand over|deliver|bhej|bhejenge|bhej denge|de denge|denge|milega|mil jayega|mil jaayega|ready by|will have|get you|supply)\b/i;
const LAUNCH_WORDS_RE = /\b(?:live|launch|launching|go live|online|opening|open|ready to use|finish|finished|complete|completed|deliver the site|delivery|launch ho|live ho|chalu|deadline|site ready|website ready)\b/i;
export function dateContext(text: string, span: Span): "content" | "launch" {
  const s = sentenceBounds(text, span.start);
  const sentence = text.slice(s.start, s.end);
  const before = text.slice(s.start, span.start);
  if (CONTENT_NOUNS_RE.test(before) && GIVE_RE.test(before) && !LAUNCH_WORDS_RE.test(sentence)) return "content";
  return "launch";
}

// ---------------------------------------------------------------------------------------------
// URLs and references

export interface UrlMatch {
  span: Span;
  url: string;
  isReference: boolean;
}

const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]{1,62}(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|org|net|io|ai|xyz|app|dev|shop|store|co|me|info|edu|cv|site|online|tech|studio|design|agency|cafe|restaurant)(?:\/[^\s)]*)?\b/gi;
const REF_CONTEXT = /(?:like|similar to|similar|something like|reference|references|example|inspired by|jaisa|jaisi|jaise|type|style|look at|check|see|e\.g\.|eg)\s*[:,-]?\s*(?:this|these|the|site|website)?\s*$/i;

export function findUrls(text: string): UrlMatch[] {
  const out: UrlMatch[] = [];
  URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = URL_RE.exec(text))) {
    if (/@/.test(text.slice(Math.max(0, m.index - 1), m.index))) continue; // part of an email
    if (/^\[/.test(text.slice(Math.max(0, m.index - 1), m.index))) continue;
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    out.push({ span: { start: m.index, end: m.index + m[0].length }, url: m[0], isReference: REF_CONTEXT.test(before) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Page lists

const PAGE_NAMES = [
  "home page", "homepage", "home", "landing page", "about us", "about", "contact us", "contact", "services", "service",
  "menu", "gallery", "photo gallery", "blog", "shop", "store", "products", "product", "pricing", "plans", "faq", "faqs",
  "portfolio", "team", "careers", "testimonials", "reviews", "booking", "enquiry", "inquiry", "admissions", "academics",
  "facilities", "events", "schedule", "timetable", "instructors", "courses", "classes", "membership", "locations",
  "projects", "clients", "news", "announcements", "downloads", "privacy policy", "terms", "login page", "dashboard",
  "catalogue", "catalog", "order", "cart", "checkout", "sections", "work", "our story", "doctors", "treatments", "appointments",
];
const PAGE_RE = new RegExp(`\\b(${PAGE_NAMES.map((p) => p.replace(/\s+/g, "\\s+")).sort((a, b) => b.length - a.length).join("|")})\\b`, "gi");
const PAGES_LABEL_RE = /\b(?:pages?|sections?|screens?|tabs?)\s*(?:needed|required|i want|we want|wanted|chahiye|:|-|–|=|are|would be|will be|like|include|including)\s*[:-]?\s*/gi;
const PAGE_COUNT_RE = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch)\s*(?:-|to)?\s*(\d{1,2})?\s*(?:-)?\s*(?:pages?|page|pager|screens?|panno|panne)\b/gi;

export interface PageListMatch {
  span: Span;
  pages: string[];
  count?: number;
}

function sentenceBounds(text: string, pos: number): Span {
  let s = pos;
  while (s > 0 && !/[.\n!?।]/.test(text[s - 1])) s--;
  let e = pos;
  while (e < text.length && !/[.\n!?।]/.test(text[e])) e++;
  return { start: s, end: e };
}

export function findPageLists(text: string): PageListMatch[] {
  const out: PageListMatch[] = [];
  // A: "Pages: home, menu, about, contact (maybe gallery)"
  PAGES_LABEL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PAGES_LABEL_RE.exec(text))) {
    const listStart = m.index + m[0].length;
    const bounds = sentenceBounds(text, listStart);
    let segment = text.slice(listStart, bounds.end);
    const cut = segment.search(/\b(?:with|plus|and also|aur bhi)\b/i);
    if (cut > 0) segment = segment.slice(0, cut);
    const items: { name: string; start: number; end: number }[] = [];
    PAGE_RE.lastIndex = 0;
    let pm: RegExpExecArray | null;
    while ((pm = PAGE_RE.exec(segment))) {
      const abs = listStart + pm.index;
      const before = text.slice(Math.max(0, abs - 12), abs).toLowerCase();
      if (/\(|maybe|shayad|optional|if possible/.test(before)) continue; // optional item, handled elsewhere
      items.push({ name: pm[0].toLowerCase(), start: abs, end: abs + pm[0].length });
    }
    if (items.length >= 2) {
      out.push({ span: { start: m.index, end: items[items.length - 1].end }, pages: unique(items.map((i) => i.name)) });
    }
  }
  // B: two or more page names in one sentence without a label
  if (!out.length) {
    PAGE_RE.lastIndex = 0;
    const hits: { name: string; start: number; end: number }[] = [];
    while ((m = PAGE_RE.exec(text))) hits.push({ name: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
    const bySentence = new Map<number, typeof hits>();
    for (const h of hits) {
      const b = sentenceBounds(text, h.start);
      const before = text.slice(Math.max(0, h.start - 12), h.start).toLowerCase();
      if (/\(|maybe|shayad|optional|if possible|no |not /.test(before)) continue;
      const list = bySentence.get(b.start) ?? [];
      list.push(h);
      bySentence.set(b.start, list);
    }
    for (const list of bySentence.values()) {
      // names must be joined by list punctuation ("home, about and contact"), not by free text
      const joined = list.every((h, i) => i === 0 || /^[\s,&/+]*(?:and|aur|or|\/|&|\+|,)?[\s,]*$/i.test(text.slice(list[i - 1].end, h.start)));
      const names = unique(list.map((h) => h.name));
      if (names.length >= 2 && joined) out.push({ span: { start: list[0].start, end: list[list.length - 1].end }, pages: names });
    }
  }
  // C: "5 page website", "3-4 pages"
  PAGE_COUNT_RE.lastIndex = 0;
  while ((m = PAGE_COUNT_RE.exec(text))) {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5 };
    const n = words[m[1].toLowerCase()] ?? parseInt(m[1], 10);
    if (!n) continue;
    const span = { start: m.index, end: m.index + m[0].length };
    if (out.some((o) => span.start < o.span.end && span.end > o.span.start)) continue;
    out.push({ span, pages: [], count: m[2] ? undefined : n });
  }
  return out;
}

function unique<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

// ---------------------------------------------------------------------------------------------
// Negations / exclusions

export interface NegationMatch {
  span: Span;
  key: string;
  term: string;
}

const EXCLUSION_TERMS: { re: string; key: string; label: string }[] = [
  { re: "blog(?:s| section| page)?", key: "features", label: "blog" },
  { re: "login|sign ?up|sign ?in|registration|user accounts?|accounts?", key: "features", label: "login" },
  { re: "payment gateway|payments?|online payments?|razorpay|checkout", key: "features", label: "payments" },
  { re: "backend|back-end|database|server side", key: "features", label: "backend" },
  { re: "admin panel|admin dashboard|dashboard|cms|admin", key: "features", label: "admin panel" },
  { re: "cart|shopping cart|e-?commerce|online store|online shop", key: "features", label: "e-commerce" },
  { re: "booking|appointments?|online booking", key: "features", label: "booking" },
  { re: "online ordering|online orders?|ordering", key: "features", label: "online ordering" },
  { re: "gallery", key: "features", label: "gallery" },
  { re: "animations?|heavy animations?", key: "features", label: "animations" },
  { re: "chat ?bot|live chat|chat", key: "features", label: "chat" },
  { re: "newsletter", key: "features", label: "newsletter" },
  { re: "videos?", key: "features", label: "video" },
  { re: "mobile app|app", key: "features", label: "mobile app" },
  { re: "search", key: "features", label: "search" },
  { re: "maintenance|retainer|monthly support|amc|support", key: "maintenance", label: "maintenance" },
  { re: "privacy policy|terms(?: and conditions)?|legal pages?", key: "legal_pages", label: "legal pages" },
  { re: "copy ?writing|content writing|text writing", key: "copy_owner", label: "copywriting" },
  { re: "logo(?: design)?|stock (?:photos|images)", key: "images_owner", label: "logo design" },
  { re: "hosting|domain", key: "domain_hosting", label: "hosting" },
  { re: "wordpress|shopify|wix|templates?|page builders?", key: "platform", label: "that platform" },
];
const TERM_ALTS = EXCLUSION_TERMS.map((t) => `(${t.re})`).join("|");
const NEG_BEFORE = new RegExp(
  `\\b(?:no|not|without|skip|nothing like|no need (?:for|of)|don'?t (?:need|want)|do not (?:need|want)|dont (?:need|want)|not required|not needed|never|avoid|exclude|excluding|minus|except|nahi chahiye|koi)\\b\\s+(?:(?:a|an|any|the|complex|complicated|heavy|fancy|separate|extra|big|large|full|proper|real|ki|ka|ke|koi|bhi|kisi)\\s+){0,3}(?:${TERM_ALTS})(?:\\s+(?:needed|required|at all|section|page|feature|functionality|integration|wala|ka|ki))?`,
  "gi",
);
const NEG_AFTER = new RegExp(
  `\\b(?:${TERM_ALTS})\\s+(?:(?:is|are|hai|hain|ki|ka|ke|wala|bhi|abhi|filhal|for now|right now|at this stage|this time)\\s+){0,3}(?:not (?:required|needed|necessary|wanted)|isn'?t (?:required|needed)|aren'?t (?:required|needed)|nahi chahiye|nahi chahiya|nahi chaiye|nhi chahiye|mat (?:dalna|rakhna|banana|dalo|rakho)|zaroorat nahi|zarurat nahi|zaroorat nhi|nahi hona chahiye|ni chahiye|nahi)\\b`,
  "gi",
);

export function findNegations(text: string): NegationMatch[] {
  const out: NegationMatch[] = [];
  const collect = (re: RegExp) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const groups = m.slice(1);
      let key = "features";
      let term = "";
      for (let i = 0; i < EXCLUSION_TERMS.length; i++) {
        if (groups[i]) {
          key = EXCLUSION_TERMS[i].key;
          term = EXCLUSION_TERMS[i].label;
          break;
        }
      }
      if (!term) continue;
      const span = { start: m.index, end: m.index + m[0].length };
      if (out.some((o) => span.start < o.span.end && span.end > o.span.start)) continue;
      out.push({ span, key, term });
    }
  };
  collect(NEG_BEFORE);
  collect(NEG_AFTER);
  // Devanagari: \b does not work on these letters, so a separate pattern without word boundaries
  NEG_HI_RE.lastIndex = 0;
  let hm: RegExpExecArray | null;
  while ((hm = NEG_HI_RE.exec(text))) {
    const span = { start: hm.index, end: hm.index + hm[0].length };
    if (out.some((o) => span.start < o.span.end && span.end > o.span.start)) continue;
    const t = HI_TERMS[hm[1]] ?? { key: "features", label: hm[1] };
    out.push({ span, key: t.key, term: t.label });
  }
  return out.sort((a, b) => a.span.start - b.span.start);
}

const HI_TERMS: Record<string, { key: string; label: string }> = {
  "ऑनलाइन ऑर्डर": { key: "features", label: "online ordering" },
  "ऑनलाइन ऑर्डरिंग": { key: "features", label: "online ordering" },
  "भुगतान": { key: "features", label: "payments" },
  "पेमेंट": { key: "features", label: "payments" },
  "ऑनलाइन पेमेंट": { key: "features", label: "payments" },
  "ब्लॉग": { key: "features", label: "blog" },
  "लॉगिन": { key: "features", label: "login" },
  "गैलरी": { key: "features", label: "gallery" },
  "बुकिंग": { key: "features", label: "booking" },
  "चैट": { key: "features", label: "chat" },
  "ऐप": { key: "features", label: "mobile app" },
  "मेंटेनेंस": { key: "maintenance", label: "maintenance" },
  "एनिमेशन": { key: "features", label: "animations" },
};
const NEG_HI_RE = /(ऑनलाइन ऑर्डरिंग|ऑनलाइन ऑर्डर|ऑनलाइन पेमेंट|भुगतान|पेमेंट|ब्लॉग|लॉगिन|गैलरी|बुकिंग|चैट|ऐप|मेंटेनेंस|एनिमेशन)\s*(?:अभी|फिलहाल|इस समय)?\s*(?:ऑनलाइन\s+)?(?:की|का|के)?\s*(?:ज़रूरत|जरूरत)?\s*(?:नहीं|नही|मत)\s*(?:है|चाहिए|चाहिये|रखना|रखें|रखो|डालना|बनाना)?/g;

// ---------------------------------------------------------------------------------------------
// Responsibilities, business, platform, domain, revisions, payment, maintenance, mobile, features, optional

export interface SimpleMatch {
  span: Span;
  key: string;
  value: string;
  title: string;
  confirmed: boolean;
  reason: string;
  meta?: PointMeta;
}

const IMG_NOUNS = "product photos?|product images?|photos and menu|photos and logo|logo and photos|brand assets|menu card|photographs?|pictures?|photos?|images?|pics|logo|menu|banners?|videos?|branding";
const TXT_NOUNS = "about us text|text|content|copy|wording|write-?ups?|descriptions?|matter|material";

const RESP_PATTERNS: { re: RegExp; key: string; value: (m: RegExpExecArray) => string; title: string }[] = [
  {
    re: new RegExp(`\\b(?:we|i|hum|ham|main|mai|client)\\s*(?:'ll|'ll be| will| will be| shall| would| can| are going to| am going to)?\\s*(?:send|provide|share|give|supply|upload|email|whatsapp|hand over|handover|arrange|mail)\\s+(?:you\\s+)?(?:the\\s+|all\\s+|our\\s+|my\\s+|some\\s+|high[- ]quality\\s+)?(?:\\w+\\s+){0,2}?(${IMG_NOUNS})\\b(?:\\s+(?:and|aur|\\+|,)\\s+(?:the\\s+)?(${IMG_NOUNS}|${TXT_NOUNS}))?`, "gi"),
    key: "images_owner",
    value: (m) => `Client supplies ${m[1].toLowerCase()}${m[2] ? ` and ${m[2].toLowerCase()}` : ""}`,
    title: "Images supplied by client",
  },
  {
    re: new RegExp(`\\b(${IMG_NOUNS})\\s+(?:hum|ham|main|mai|me|we|i)\\s+(?:khinch ke\\s+|click karke\\s+|abhi\\s+|jaldi\\s+|baad me\\s+|khud\\s+)?(?:de denge|denge|de dunga|de dungi|de doonga|dunga|dungi|doonga|bhej denge|bhejenge|bhej dunga|bhej dungi|bhejunga|bhejungi|share kar denge|share karenge|provide kar denge|de sakte hain|dedenge|bhej dete hain|de dete hain)`, "gi"),
    key: "images_owner",
    value: (m) => `Client supplies ${m[1].toLowerCase()}`,
    title: "Images supplied by client",
  },
  {
    re: new RegExp(`\\b(?:(?:my|our|the|all the|all)\\s+)?(logo|branding|brand assets|brand kit|colou?r palette|colou?rs and fonts|photographs?|product photos?|photos?|images?|pics|content|text)\\s+(?:is|are|hai|hain)\\s+(?:already\\s+|all\\s+)?(?:ready|done|available|finali[sz]ed|with (?:me|us|the \\w+)|being (?:shot|clicked|taken|edited|prepared))(?:\\s+(?:to hand over|to share|next week|this week))?\\b|\\b(?:we|i)\\s+(?:already\\s+)?(?:have|got)\\s+(?:all\\s+)?(?:a |an |the |our |my )?(?:existing\\s+|ready\\s+|product\\s+|good\\s+|professional\\s+|hd\\s+)?(logo|branding|brand guidelines|brand manual|photographs|photos|images|pics|content|text|all the content|all content)\\b`, "gi"),
    key: "images_owner",
    value: (m) => `Client has ${(m[1] ?? m[2]).toLowerCase()} ready`,
    title: "Brand assets ready",
  },
  {
    re: new RegExp(`\\b(${IMG_NOUNS})\\b(?:\\s+(?:aur|and|&)\\s+(${IMG_NOUNS}))?(?:\\s+(?!nahi|nhi|nai)\\w+){0,2}?\\s+(?:already\\s+|bhi\\s+|sab\\s+|bahut\\s+)?(?:(?:hamare|humare|mere|apne)\\s+paas\\s+)?(?:already\\s+|bhi\\s+|bahut\\s+)?(?:hai|hain|ready hai|ready hain|available hai|available hain|taiyar hai|taiyar hain)\\b`, "gi"),
    key: "images_owner",
    value: (m) => `Client has ${m[1].toLowerCase()}${m[2] ? ` and ${m[2].toLowerCase()}` : ""} ready`,
    title: "Brand assets ready",
  },
  {
    re: new RegExp(`\\b(${IMG_NOUNS})\\b(?:\\s+(?:and|aur|&)\\s+(${IMG_NOUNS}))?\\s+(?:we|i|hum|main)\\s+(?:will|'ll|can|shall)\\s+(?:give|send|share|provide|supply)\\b`, "gi"),
    key: "images_owner",
    value: (m) => `Client supplies ${m[1].toLowerCase()}${m[2] ? ` and ${m[2].toLowerCase()}` : ""}`,
    title: "Images supplied by client",
  },
  {
    re: new RegExp(`\\b(${TXT_NOUNS})\\b(?:\\s+(?:for (?:each|all|every) pages?|for pages?))?\\s+(?:i|we|hum|ham|main|mai)\\s+(?:will\\s+|'ll\\s+|khud\\s+|myself\\s+|ourselves\\s+)?(?:(?!aap|you)\\w+\\s+){0,2}?(?:write|likh|likhenge|likh denge|likh dunga|likh dungi|likhunga|likhungi|denge|de denge|provide|send|bhejenge|bhej denge)\\b`, "gi"),
    key: "copy_owner",
    value: (m) => `Client supplies the ${m[1].toLowerCase()}`,
    title: "Text supplied by client",
  },
  {
    re: new RegExp(`\\b(?:we|i|hum|main|mai)\\s*(?:'ll| will| shall| can| would)?\\s*(?:write|provide|send|give|supply|share|prepare|do)\\s+(?:you\\s+)?(?:the\\s+|all\\s+|our\\s+|my\\s+)?(?:\\w+\\s+){0,2}?(${TXT_NOUNS})\\b`, "gi"),
    key: "copy_owner",
    value: (m) => `Client supplies the ${m[1].toLowerCase()}`,
    title: "Text supplied by client",
  },
  {
    re: new RegExp(`\\b(${TXT_NOUNS})\\s+(?:hum|ham|main|mai|we|i)\\s+(?:de denge|denge|likh denge|likhenge|likh dunga|de dunga|bhej denge|provide kar denge|ready hai)`, "gi"),
    key: "copy_owner",
    value: (m) => `Client supplies the ${m[1].toLowerCase()}`,
    title: "Text supplied by client",
  },
  {
    re: /\b(?:content|text|copy|matter)\s+(?:is|hai)\s+(?:already\s+)?(?:ready|done|available|final)\b/gi,
    key: "copy_owner",
    value: () => "Client has the text ready",
    title: "Text ready",
  },
  {
    re: /\b(?:you|aap|tum)\s+(?:will\s+|can\s+|should\s+|have to\s+|need to\s+)?(?:write|likh|likhna|likho|create the content|do the content|handle the content|provide the content|source (?:the )?(?:photos|images|content))\b|\binclude (?:copy ?writing|content writing)\b|\bcontent writing (?:bhi|also)\b/gi,
    key: "copy_owner",
    value: () => "Builder writes the text",
    title: "Builder writes the text",
  },
];

const BUSINESS_NOUNS =
  "wedding photographer|wholesale business|wholesaler|distributor|skincare brand|tea brand|protein bar brand|clothing brand|d2c brand|youtube channel|handloom store|saree store|e-?commerce store|online store|exporter|manufacturer|trader|trading company|chartered accountant|advocate|dentist|physiotherapist|yoga teacher|tutor|consultant|freelancer|influencer|creator|blogger|author|artist|musician|caterer|catering|guest house|co-?living|real estate agent|property dealer|interiors|architecture firm|design studio|marketing agency|digital agency|it company|software company|saas|fintech|edtech|university|kirana store|kirana shop|cafe|café|coffee shop|restaurant|dhaba|cloud kitchen|bakery|sweet shop|salon|saloon|parlour|parlor|spa|clinic|dental clinic|hospital|pharmacy|medical store|gym|fitness studio|yoga studio|school|college|coaching institute|coaching centre|coaching center|coaching|institute|academy|tuition|library|shop|store|boutique|kirana|grocery|supermarket|showroom|hotel|resort|homestay|hostel|pg|studio|agency|firm|law firm|ca firm|startup|company|ngo|trust|foundation|brand|clothing brand|d2c brand|real estate|builder|construction company|travel agency|tour company|photography|photographer|wedding planner|event company|interior designer|architect|consultancy|consulting firm|logistics company|manufacturing unit|factory|crane services|rental service|car rental|pet shop|pet grooming|dairy|farm|nursery|preschool|playschool|daycare|clinic chain|diagnostic centre|lab|jewellery shop|jeweller|furniture store|electronics shop|mobile shop|computer shop|cyber cafe|printing press|tailor|dukaan|dukan|restaurant chain|food truck|tiffin service|mess|canteen|saree shop|garments shop|gift shop|flower shop|florist|bookstore|stationery shop|hardware shop|paint shop|tiles showroom|solar company|ev dealership|bike showroom|car dealership|driving school|dance academy|music academy|art studio|tattoo studio|barber shop|men's salon|unisex salon|beauty parlour|makeup artist|fitness trainer|dietician|nutritionist|physiotherapy clinic|ayurveda clinic|homeopathy clinic|veterinary clinic|animal shelter|temple|church|mosque|gurudwara|society|association|club|sports academy|cricket academy|swimming pool|turf|gaming cafe|co-?working space|office";
const BUSINESS_RE = new RegExp(
  `\\b(?:opening|starting|launching|started|run|running|own|owning|have|has|manage|managing|for|of|hai|chalata|chalati|chalate|chala raha|chala rahi|ek|are|am|is|we're|i'm|it's|its|my|our|mera|meri|hamara|hamari|humara|humari|apna|apni)\\s+(?:a|an|my|our|the|ek|apna|apni|apne|new|a new|small|chhota|chhoti|local)?\\s*(?:[A-Za-z0-9&'-]+\\s+){0,2}?(${BUSINESS_NOUNS})\\b(?:\\s+(?:in|at|near|based in|from)\\s+([A-Za-z][a-zA-Z]+(?:\\s[A-Z][a-zA-Z]+)?)|\\s+([A-Z][a-zA-Z]+)\\s+(?:se|me|mein)\\b)?`,
  "gi",
);
const BUSINESS_POST_RE = new RegExp(`\\b(${BUSINESS_NOUNS})\\s+(?:ke liye|ka|ki|ke|hai|hain|hoon|hun|hu|wala|wali|mein|me|website|site|web ?site|app|portal|chalata|chalati|chalate|business)\\b(?:\\s+(?:ke liye\\s+)?([A-Z][a-zA-Z]+)\\s+(?:se|me|mein)\\b)?`, "gi");
const CITY_STOP = new Set(["time", "town", "india", "the", "a", "an", "my", "our", "this", "that", "which", "there", "here", "general", "future", "phase", "house", "order", "advance", "front", "short", "total", "hindi", "english", "mind", "fact", "case", "return", "person", "detail", "touch", "charge", "place", "progress", "stock", "demand", "use", "any", "all", "one", "two", "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december"]);
const BUSINESS_HI_RE = /(कैफे|रेस्टोरेंट|रेस्टोरेन्ट|सैलून|सलून|क्लिनिक|अस्पताल|स्कूल|कोचिंग|जिम|दुकान|होटल|कंपनी|स्टार्टअप|एजेंसी|ब्रांड|बुटीक|स्टूडियो|अकादमी|इंस्टीट्यूट|फर्म|एनजीओ|ट्रस्ट|किराना|फार्मेसी|बेकरी)\s*(?:के लिए|की|का)?/g;

const PLATFORM_RE = /\b(wordpress|shopify|wix|webflow|squarespace|framer|react(?:\.js)?|next\.?js|vue|angular|laravel|php|django|flutter|react native|html(?:\/css)?|html5|bubble|elementor|woocommerce|magento|android|ios|kotlin|swift)\b/gi;
const PLATFORM_CONTEXT = /(?:prefer|preferred|preferably|use|using|in|on|with|built|build|made|banao|banana|chahiye|me|mein|par|pe|only|based|stack|please)\s*(?:a|an|the|wala)?\s*$/i;

const DOMAIN_RE = /\b(?:(?:we|i|hum|main)\s+(?:already\s+)?(?:have|own|got|bought|purchased|took|le liya|le rakha|hai|liya hai)\s+(?:a |an |the |our |my |apna )?(?:existing\s+|old\s+)?(domain(?: name)?(?: and hosting)?|hosting(?: and domain)?|website|site|domain and hosting)\b|\b(?:domain|hosting|domain and hosting|hosting and domain)\s+(?:is|hai|already|already hai|we already|is already|hum ne|humne|maine|i have|we have)\s*(?:already\s+)?(?:there|taken|booked|purchased|bought|with us|hai|le liya|le rakha hai|ready|done|available)\b|\b(?:migrate|deploy|put|host|upload)\s+(?:it\s+|the site\s+|everything\s+)?(?:to|on)\s+(?:our|my|the)\s+(?:live\s+|existing\s+)?domain\b)/gi;
const DOMAIN_NEED_RE = /\b(?:don'?t|dont|do not|nahi|nhi)\s+have\s+(?:a\s+|any\s+)?(?:domain|hosting)(?:\s+(?:yet|abhi|name))?|\b(?:domain|hosting)\s+(?:we|i)\s+(?:don'?t|dont|do not)\s+have|\b(?:domain|hosting)\s+(?:abhi\s+)?(?:lena hai|lena h|nahi hai|nhi hai|nahi liya|lena padega|lena baaki hai)|\b(?:domain|hosting)\s+(?:bhi\s+)?(?:aap|tum|you)\s+(?:hi\s+)?(?:le lo|lelo|kar do|arrange|buy|setup|set up|le lena|le lijiye)|\b(?:need|buy|purchase|book|set ?up|arrange|suggest|recommend)\s+(?:a |the |new )?(?:domain|hosting|domain and hosting|domain \+ hosting)\b|\b(?:domain|hosting)\s+(?:bhi\s+)?(?:aap|tum|you)\s+(?:le lo|lelo|kar do|arrange|buy|setup|set up)\b|\bdomain (?:and|aur|\+) hosting (?:bhi )?(?:chahiye|needed|required|aap)/gi;
const FORMS_RE = new RegExp(`\\b(?:(?:enquiries|inquiries|enquiry|queries|form submissions|submissions|leads|messages|data|entries|the form|contact form|forms?|enquiry form|bookings?|orders?)\\s+(?:should\\s+|must\\s+|to\\s+|will\\s+|can\\s+|need to\\s+)?)?(?:go|come|be sent|be forwarded|land|arrive|reach|forwarded|sent|delivered|aana chahiye|aani chahiye|aaye|aana|jaaye|jaye|jaana chahiye)\\s+(?:directly\\s+)?(?:to|on|at|in|into|me|mein|pe|par)\\s+(?:my|our|mere|hamare|humare|the)?\\s*(?:office\\s+|work\\s+|business\\s+|company\\s+)?(gmail|email|e-mail|mail|inbox|whatsapp(?: number)?|phone|number|google sheets?|sheets?|excel|crm|\\[EMAIL_\\d+\\]|\\[PHONE_\\d+\\])\\b|\\b(whatsapp(?: number)?|email|gmail|google sheets?|sheets?|\\[EMAIL_\\d+\\]|\\[PHONE_\\d+\\])\\s+(?:pe|par|me|mein)\\s+(?:aana chahiye|aani chahiye|aaye|aana|jaaye|jaye|jaana chahiye|bhej do|bhejo|aayein|milna chahiye)\\b`, "gi");
const USERS_ROLES = "super admins?|admins?|administrators?|teachers?|students?|customers?|retailers?|members?|parents?|staff|guests?|owners?|managers?|vendors?|drivers?|doctors?|patients?|trainers?|employees?|agents?|dealers?|suppliers?|office staff|wholesalers?|clients?|sellers?|buyers?|riders?|delivery (?:boys?|partners?)|volunteers?|donors?|users?";
const USERS_RE = new RegExp(`\\b(${USERS_ROLES})\\b`, "gi");
const USERS_CONTEXT = /\b(?:login|logins|log in|log-in|sign ?in|role|roles|panel|dashboard|access|portal|accounts?|signup|sign up|honge|hoga|ke liye app|ke liye portal|user types?|can see|can view|can edit|can manage|manage|ka login|ke liye login)\b/i;
const INTEG_RE = /\b(razorpay|paytm|phonepe|google pay|gpay|upi|stripe|payu|cashfree|instamojo|ccavenue|tally|zoho(?: books| crm)?|google sheets?|whatsapp (?:api|business api|reminders?|notifications?|alerts?)|reminders? on whatsapp|sms (?:gateway|alerts?|otp)|msg91|twilio|firebase|aws|shiprocket|delhivery|quickbooks|hubspot|salesforce|mailchimp|sendgrid|zapier|google calendar|zoom|erp|crm|google maps api|aadhaar|digilocker|gst portal)\b/gi;
const APP_PLATFORMS_RE = /\b(android(?:\s+(?:and|aur|&|\+|\/|,)\s+(?:ios|iphone|apple)(?:\s+(?:both|dono))?)?|(?:ios|iphone)(?:\s+(?:and|aur|&|\+|\/)\s+android)?|both (?:android and ios|platforms|android & ios)|android first|android only|ios only|play store(?: and app store)?|app store|pwa)\b/gi;
const BRAND_RE = /\b(logo(?: design)?|colou?r palette|palette|fonts?|typography|brand guidelines?|brand book|brand manual|business cards?|visiting cards?|letterheads?|packaging(?: labels?| design)?|labels?|stationery|social media kit|social media templates?|brochures?|flyers?|signage|app icon|icon|favicon|tagline|brand name|naming|mock-?ups?)\b/gi;
const CONTENT_RE = /\b(?:(\d+)\s*(?:x\s*)?)?(blog articles?|blog posts?|articles?|blogs?|posts?|captions?|scripts?|reels?|videos?|emails?|newsletters?|product descriptions?|descriptions?|pages? of copy|website copy|web copy|ad copy|taglines?|social media posts?|linkedin posts?|press releases?|case studies|case study|whitepapers?|ebooks?|brochure copy)\b(?:\s+(?:of|per|a)\s+(\d+(?:-\d+)?)\s*words?)?/gi;
const LEGAL_RE = /\b(privacy policy|terms (?:and|&) conditions|terms of (?:service|use)|t&c|t and c|refund policy|return policy|cancellation policy|shipping policy|disclaimer|cookie policy|legal pages?)\b/gi;
const REF_BRANDS = "cult\\.fit|playo|swiggy|zomato|instagram|amazon|flipkart|myntra|nykaa|pixieset|behance|dribbble|airbnb|zepto|blinkit|urban ?company|practo|notion|linear|apple|uber|ola|bluetokai|starbucks|third wave|chaayos|lenskart|boat|mamaearth|wakefit|sugar cosmetics|dunzo|meesho|unacademy|byju'?s|physics ?wallah|cred|zerodha|groww|makemytrip|oyo|treebo|bookmyshow|netflix|spotify|medium|substack|canva|figma|stripe|pinterest|squarespace templates?|wix templates?";
const REF_RE = new RegExp(`\\b(?:something\\s+|site\\s+|website\\s+|design\\s+|look\\s+|feel\\s+|layout\\s+)?(?:like|similar to|same as|inspired by|along the lines of|in the style of|jaisa|jaisi|jaise|jesa)\\s+(?:the\\s+)?(?:sites?\\s+on\\s+|website of\\s+|app of\\s+)?(${REF_BRANDS}|[A-Z][\\w.&'-]+(?:\\s(?:[A-Z][\\w.&'-]+))?)(?:\\s+(?:app|site|website|wali site|wala look|ka look|ki site))?\\b|\\b(${REF_BRANDS}|[A-Z][\\w.&'-]+)\\s+(?:jaisa|jaisi|jaise|jesa|type|wala|wali|style)\\s+(?:look|feel|design|site|website|app|layout|style|ui|look and feel)?`, "gi");
const REF_BRANDS_RE = new RegExp(`^(?:${REF_BRANDS})$`, "i");
const REF_STOP = new Set(["this", "that", "these", "those", "the", "a", "an", "my", "our", "your", "it", "i", "we", "you", "what", "something", "some", "any", "whatsapp", "google", "youtube", "facebook", "wordpress", "shopify", "wix", "razorpay", "paytm", "phonepe", "upi", "excel", "hindi", "english", "home", "pages", "menu", "contact", "about", "before", "after", "when", "then", "also", "mobile", "web", "website", "app", "india", "us", "me"]);
const RECOMMEND_RE = /\b(?:whatever you (?:recommend|suggest|prefer|think|say)|(?:as|what) you (?:recommend|suggest)|you (?:can )?(?:recommend|suggest|decide)|your call|up to you|aap (?:suggest|bolo|batao|decide|bata do)(?: karo| kar do| do)?|jo aap (?:suggest|bolo|batao|kaho|kahe|bole)(?: karo)?|aap hi (?:decide|suggest|batao)|or whatever|jo (?:bhi )?(?:aap|tum) (?:bolo|kaho|suggest)|aapki marzi|jaisa aap (?:bolo|kaho|suggest karo))\b/gi;
const PLATFORM_WORDS_RE = /\b(?:platform|stack|tech|technology|wordpress|shopify|wix|framework|dashboard|app|website builder|cms|language|code|custom|react|php|flutter|web)\b/i;
const REVISION_RE = /\b(\d+|one|two|three|four|five|unlimited|ek|do|teen|multiple|few)\s+(?:rounds?\s+of\s+)?(?:revisions?|changes|iterations|edits|modifications|corrections|rounds)\b/gi;
const PAYMENT_RE = /\b(?:(?:pay(?:ment)?\s+(?:in\s+)?)?(?:\d+|two|three|four|do|teen|char)\s+milestones?|(?:paid|pay|payment|billing|billed)\s+monthly(?:\s+on\s+the\s+\d+(?:st|nd|rd|th))?|monthly (?:payment|billing|retainer)|(\d{1,3})\s*%\s*(?:advance|upfront|in advance|on completion|on delivery|after)|advance\s+payment|full payment (?:after|on) (?:completion|delivery)|pay(?:ment)? (?:after|on) (?:completion|delivery|launch)|paid on delivery|milestone[- ]based|milestones?|installments?|instalments?|half (?:now|advance|upfront)|50-50|half and half|token amount)\b/gi;
const MAINT_RE = /\b(?:(?:maintain|maintenance|support|amc|manage|look after)\b[^.?!\n]{0,25}?\bfor\s+(?:a|an|one|\d+|ek|six|6|12)\s+(?:year|years|month|months|saal|mahine)|(?:\d+|ek|do|six|6|12)\s*(?:mahine|months?|saal|years?)\s*(?:ka\s+|ki\s+|of\s+|ke liye\s+|ke\s+)?(?:support|maintenance|amc|warranty)|training (?:on how |on )?to (?:add|edit|update|manage|change)[^.?!\n]{0,40}?(?:myself|ourselves|khud|on my own)|(?:add|edit|update|change) (?:products|content|prices|text|photos|items)\s+(?:myself|ourselves|khud|on my own|on our own)|(?:ongoing|monthly|yearly|annual)\s+(?:support|maintenance|updates|retainer)|maintenance (?:contract|package|plan|bhi chahiye|chahiye|also)|amc|retainer|(?:maintain|manage|update)\s+(?:it|the site|the website)\s+(?:yourself|ourselves|myself|in-?house|monthly|later|regularly)|we(?:'ll| will) (?:take care of|handle|manage|maintain) (?:hosting|updates|maintenance|the site)|i(?:'ll| will) (?:take care of|handle|manage|maintain) (?:hosting|updates|maintenance|the site)|update (?:it|text|content|photos|prices)\s+(?:myself|ourselves|on my own|on our own|khud))\b/gi;
const MOBILE_RE = /\b(?:(?:work|works|open|opens|load|loads|look|looks|dikhe|dikhna chahiye|chale|chalna chahiye)\s+(?:properly\s+|well\s+|fine\s+|good\s+|fast\s+|sahi\s+|sabse pehle\s+|acche se\s+|achhe se\s+)?(?:on|pe|par)\s+(?:cheap\s+|low[- ]end\s+|all\s+|every\s+|basic\s+|old\s+|sasta\s+|sab\s+)?(?:mobiles?|phones?|android phones?|mobile phones?|smartphones?|devices)|mobile (?:pe|par) (?:sabse pehle|sahi|achha|accha|theek)(?:\s+\w+){0,2}|mobile[- ]?friendly|mobile[- ]?responsive|fully responsive|responsive(?: design| website| site)?|mobile[- ]first|works? on (?:phone|mobile)|phone (?:friendly|par|pe) (?:bhi|also)?|mobile (?:par|pe|mein) (?:bhi\s+)?(?:sahi|theek|achha|accha)\s*(?:dikhe|dikhna|chale|chalna)|mobile pe sahi dikhe|responsive hona chahiye|desktop and mobile|mobile and desktop|all devices)\b/gi;

const FEATURE_PHRASES: { re: string; label: string }[] = [
  { re: "order on whatsapp|whatsapp (?:pe|par|se) order(?:ing)?|whatsapp ordering|orders? (?:on|via|through) whatsapp", label: "WhatsApp ordering" },
  { re: "whatsapp (?:pe|par) (?:puch|pooch|message|msg|baat|contact|enquir)[a-z]*|enquir(?:y|ies) on whatsapp", label: "WhatsApp enquiry" },
  { re: "buy now (?:button|link)|amazon (?:link|button)|link(?:ed)? to amazon|flipkart link", label: "Buy-now link" },
  { re: "fee tracking|attendance tracking|track(?:ing)? (?:fees?|attendance)(?: and (?:fees?|attendance))?|fees? and attendance", label: "Fee and attendance tracking" },
  { re: "membership renewal reminders?|renewal reminders?|fee reminders?|payment reminders?|sms reminders?|reminders? on whatsapp", label: "Reminders" },
  { re: "diet plan(?: pdf)?s?", label: "Diet plan PDF" },
  { re: "trainer se chat|chat with (?:trainer|doctor|support|us)", label: "Chat" },
  { re: "attendance qr(?: scan)?|qr (?:scan|code)(?: se)?", label: "QR scan" },
  { re: "youtube embeds?|embedded videos?|youtube videos?", label: "YouTube embeds" },
  { re: "contact form|enquiry form|inquiry form|lead form|form for enquiries|contact us form", label: "Contact form" },
  { re: "whatsapp(?: chat)? button|whatsapp (?:chat|integration|link|button)|click[- ]to[- ]whatsapp|whatsapp pe message|whatsapp se contact|whatsapp (?:par|pe) (?:redirect|le jaye|link)", label: "WhatsApp button" },
  { re: "online ordering|order online|ordering system|food ordering|online orders?|ordering", label: "Online ordering" },
  { re: "online booking|booking (?:form|system|page)|appointment booking|book (?:an )?appointments?|appointments? (?:form|booking)|booking", label: "Booking" },
  { re: "payment gateway|online payments?|razorpay|paytm integration|upi payments?|take payments|accept payments|payment integration|payments", label: "Payments" },
  { re: "google maps?(?: integration| embed)?|map integration|embedded map|location map|maps", label: "Google Maps" },
  { re: "admin panel|admin dashboard|cms(?: back-?end)?|content management|backend panel|admin", label: "Admin panel / CMS" },
  { re: "blog(?: section| page)?", label: "Blog" },
  { re: "photo gallery|image gallery|gallery(?: page| section)?", label: "Gallery" },
  { re: "login|sign ?up|user accounts?|registration|signup\\/login|login\\/signup", label: "Login / accounts" },
  { re: "shopping cart|add to cart|cart|checkout|e-?commerce|online store|online shop|sell online|product catalogue?", label: "E-commerce" },
  { re: "search(?: bar| feature| functionality)?|filters?", label: "Search / filters" },
  { re: "chat ?bot|live chat|ai chat", label: "Chatbot / live chat" },
  { re: "newsletter|email sign-?up|subscribe form", label: "Newsletter" },
  { re: "instagram feed|insta feed|social media feed|social links|instagram link", label: "Social feed / links" },
  { re: "testimonials?(?: section)?|reviews? section|google reviews", label: "Testimonials" },
  { re: "pdf downloads?|downloadable pdfs?|brochure download|download (?:brochure|forms|circulars)", label: "PDF downloads" },
  { re: "seo|on-?page seo|basic seo|seo setup|search engine", label: "Basic SEO" },
  { re: "google analytics|analytics|search console", label: "Analytics" },
  { re: "multi-?language|multilingual|hindi (?:and|aur|\\/) english|english (?:and|aur|\\/) hindi|language switcher|bilingual", label: "Multi-language" },
  { re: "dark mode", label: "Dark mode" },
  { re: "video(?: section| background)?|videos", label: "Video" },
  { re: "animations?", label: "Animations" },
  { re: "ssl|https", label: "SSL (HTTPS)" },
  { re: "email (?:alerts?|notifications?)|notifications? on email|form (?:to|->) email|enquiries? (?:to|on) (?:my )?email", label: "Email notifications" },
  { re: "quote calculator|price calculator|calculator", label: "Calculator" },
  { re: "timetable|class schedule|schedule page|schedule", label: "Schedule" },
  { re: "menu (?:page|section|card|pdf)|digital menu", label: "Menu" },
  { re: "mobile app|android app|ios app", label: "Mobile app" },
  { re: "dashboard|reports?|reporting", label: "Dashboard / reports" },
  { re: "invoice|invoicing|billing", label: "Invoicing / billing" },
  { re: "otp|sms|phone verification", label: "SMS / OTP" },
  { re: "tracking|order tracking|progress tracking", label: "Tracking" },
  { re: "upload|file upload|image upload", label: "Uploads" },
];
const FEATURE_RE = new RegExp(`\\b(?:${FEATURE_PHRASES.map((f) => `(${f.re})`).join("|")})\\b`, "gi");
const HEDGE_RE = /\b(?:maybe|may be|perhaps|possibly|if possible|would be (?:great|nice|good|cool)|nice to have|good to have|optional|optionally|later|in future|future|phase 2|eventually|someday|not sure|not now|if budget allows|if it fits|agar ho sake|ho sake to|sako to|sake to|to badhiya|to accha|to acha|badhiya rahega|accha rahega|possible ho to|if you can|if doable|shayad|baad mein|baad me|ho jaye to|ho jaaye to|if we can|can we also|also want|would love|ideally|preferably|thinking of|considering|thinking about|open to)\b/gi;
const WANT_CONTEXT = /\b(?:need|needs|needed|want|wants|wanted|require|required|requires|must|should|include|including|with|add|having|has|have|chahiye|hona chahiye|chahiya|chaiye|rakhna|dalna|lagana|banana|features?|functionality|plus|also|and|:|-|•|\*|\d\.)\b/i;

export interface FeatureMatch {
  span: Span;
  label: string;
  optional: boolean;
  hedge?: string;
}

export function findFeatures(text: string, negations: NegationMatch[]): FeatureMatch[] {
  const hedges: Span[] = [];
  HEDGE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEDGE_RE.exec(text))) hedges.push({ start: m.index, end: m.index + m[0].length });
  const out: FeatureMatch[] = [];
  FEATURE_RE.lastIndex = 0;
  while ((m = FEATURE_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    if (negations.some((n) => span.start < n.span.end && span.end > n.span.start)) continue;
    let label = "";
    for (let i = 0; i < FEATURE_PHRASES.length; i++) if (m[i + 1]) { label = FEATURE_PHRASES[i].label; break; }
    if (!label) continue;
    const sentence = sentenceBounds(text, span.start);
    // optional when a hedge sits within the same sentence and within ~60 chars
    const hedge = hedges.find((h) => h.start >= sentence.start && h.end <= sentence.end && Math.abs(h.start - span.start) < 70);
    const bracket = /\(\s*$/.test(text.slice(Math.max(0, span.start - 3), span.start)) && /^\s*\)/.test(text.slice(span.end, span.end + 3));
    const asked = text[sentence.end] === "?" || /^\s*(?:do you|can you|could you|will you|would you|is it possible|kya)\b/i.test(text.slice(sentence.start, sentence.end));
    const before = text.slice(sentence.start, span.start);
    const after = text.slice(span.end, sentence.end);
    const wanted = WANT_CONTEXT.test(before) || WANT_CONTEXT.test(after) || /^[\s•*\-–\d.)]*$/.test(before);
    if (hedge || bracket || asked) {
      const start = Math.min(span.start, hedge?.start ?? span.start);
      const end = Math.max(span.end, hedge?.end ?? span.end);
      const quoteSpan = { start: Math.max(start, sentence.start), end: Math.min(end, sentence.end) };
      out.push({ span: quoteSpan, label, optional: true, hedge: hedge ? text.slice(hedge.start, hedge.end) : bracket ? "in brackets" : "asked as a question" });
      continue;
    }
    if (!wanted) continue;
    if (out.some((o) => o.label === label)) continue;
    out.push({ span, label, optional: false });
  }
  return out;
}

export function findSimple(text: string, language: "en" | "hi" | "hinglish", projectType: string = "website"): SimpleMatch[] {
  const out: SimpleMatch[] = [];
  const overlaps = (s: Span) => out.some((o) => s.start < o.span.end && s.end > o.span.start && o.key !== "features");
  let m: RegExpExecArray | null;
  const sentenceOf = (pos: number) => sentenceBounds(text, pos);

  for (const p of RESP_PATTERNS) {
    p.re.lastIndex = 0;
    while ((m = p.re.exec(text))) {
      const span = { start: m.index, end: m.index + m[0].length };
      if (overlaps(span)) continue;
      out.push({ span, key: p.key, value: p.value(m), title: p.title, confirmed: true, reason: "Responsibility stated" });
    }
  }

  BUSINESS_RE.lastIndex = 0;
  let businessFound = false;
  while ((m = BUSINESS_RE.exec(text))) {
    const noun = m[1];
    let city: string | undefined = m[2] ?? m[3];
    if (city && CITY_STOP.has(city.toLowerCase())) city = undefined;
    const nounStart = m.index + m[0].indexOf(noun);
    const span = { start: nounStart, end: city ? m.index + m[0].length : nounStart + noun.length };
    if (overlaps(span) || businessFound) continue;
    businessFound = true;
    out.push({ span, key: "business", value: `${noun.toLowerCase()}${city ? ` in ${city}` : ""}`, title: "Business", confirmed: true, reason: "Business named" });
  }
  if (!businessFound) {
    BUSINESS_POST_RE.lastIndex = 0;
    if ((m = BUSINESS_POST_RE.exec(text))) {
      const city = m[2] && !CITY_STOP.has(m[2].toLowerCase()) ? m[2] : undefined;
      const span = { start: m.index, end: city ? m.index + m[0].length : m.index + m[1].length };
      if (!overlaps(span)) {
        businessFound = true;
        out.push({ span, key: "business", value: `${m[1].toLowerCase()}${city ? ` in ${city}` : ""}`, title: "Business", confirmed: true, reason: "Business named" });
      }
    }
  }
  if (!businessFound && language === "hi") {
    BUSINESS_HI_RE.lastIndex = 0;
    if ((m = BUSINESS_HI_RE.exec(text))) {
      const span = { start: m.index, end: m.index + m[1].length };
      out.push({ span, key: "business", value: m[1], title: "Business", confirmed: true, reason: "Business named" });
    }
  }

  PLATFORM_RE.lastIndex = 0;
  const platforms: string[] = [];
  let platformSpan: Span | null = null;
  while ((m = PLATFORM_RE.exec(text))) {
    if (projectType === "mobile" && /^(?:android|ios|kotlin|swift)$/i.test(m[0])) continue; // app platforms, handled below
    const before = text.slice(Math.max(0, m.index - 25), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 25);
    if (!PLATFORM_CONTEXT.test(before) && !/^\s*(?:preferred|prefer|me|mein|par|pe|chahiye|only|based|site|website|pe banao|me banao|wala)/i.test(after)) continue;
    if (/\b(?:no|not|without|nahi|don'?t)\s+(?:\w+\s+){0,2}$/i.test(before)) continue;
    platforms.push(m[0]);
    platformSpan = platformSpan ? { start: platformSpan.start, end: m.index + m[0].length } : { start: m.index, end: m.index + m[0].length };
  }
  if (platformSpan && platforms.length) {
    // keep the span tight if there are several platforms far apart
    const uniq = unique(platforms.map((p) => p.toLowerCase()));
    out.push({ span: platformSpan.end - platformSpan.start > 80 ? { start: platformSpan.start, end: platformSpan.start + platforms[0].length } : platformSpan, key: "platform", value: uniq.join(", "), title: "Platform", confirmed: uniq.length <= 2, reason: uniq.length <= 2 ? "Platform named" : "Several platforms listed; preference unsettled" });
  }
  // "whatever you recommend": the platform is left open, even if one was named in the same breath
  RECOMMEND_RE.lastIndex = 0;
  while ((m = RECOMMEND_RE.exec(text))) {
    const sb = sentenceOf(m.index);
    const sentence = text.slice(sb.start, sb.end);
    if (!PLATFORM_WORDS_RE.test(sentence)) continue;
    const existing = out.find((o) => o.key === "platform" && o.span.start >= sb.start && o.span.end <= sb.end);
    if (existing) {
      existing.confirmed = false;
      existing.reason = `Preference left open ("${m[0]}")`;
      existing.span = { start: existing.span.start, end: m.index + m[0].length };
    } else {
      let start = sb.start;
      while (start < m.index && /\s/.test(text[start])) start++;
      const span = m.index + m[0].length - start > 140 ? { start: m.index, end: m.index + m[0].length } : { start, end: m.index + m[0].length };
      out.push({ span, key: "platform", value: "Left to the builder", title: "Platform", confirmed: false, reason: "Preference left open; a recommendation still needs the client's yes" });
    }
    break;
  }

  // Forms: where do enquiries go?
  FORMS_RE.lastIndex = 0;
  if ((m = FORMS_RE.exec(text))) {
    const dest = (m[1] ?? m[2] ?? "").toLowerCase();
    const value = /\[email/.test(dest) ? "An email address (given)" : /\[phone/.test(dest) ? "A phone / WhatsApp number (given)" : /whatsapp/.test(dest) ? "WhatsApp" : /sheet|excel/.test(dest) ? "Google Sheet" : /gmail|mail|inbox/.test(dest) ? "Email" : /crm/.test(dest) ? "CRM" : dest;
    out.push({ span: { start: m.index, end: m.index + m[0].length }, key: "forms_delivery", value, title: "Where enquiries go", confirmed: true, reason: "Destination stated" });
  }

  // Users and roles (web and mobile apps)
  {
    USERS_RE.lastIndex = 0;
    const hits: { role: string; start: number; end: number }[] = [];
    while ((m = USERS_RE.exec(text))) hits.push({ role: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length });
    const bySentence = new Map<number, typeof hits>();
    for (const h of hits) {
      const b = sentenceOf(h.start);
      const list = bySentence.get(b.start) ?? [];
      list.push(h);
      bySentence.set(b.start, list);
    }
    for (const [start, list] of bySentence) {
      const b = sentenceOf(start);
      const sentence = text.slice(b.start, b.end);
      const roles = unique(list.map((h) => h.role.replace(/s$/, "")));
      if (!USERS_CONTEXT.test(sentence)) continue;
      if (roles.every((r) => r === "user" || r === "client")) continue;
      const span = list[list.length - 1].end - list[0].start < 100 ? { start: list[0].start, end: list[list.length - 1].end } : { start: list[0].start, end: list[0].end };
      out.push({ span, key: "users", value: roles.join(", "), title: "User roles", confirmed: true, reason: "Roles named" });
      break;
    }
  }

  // Data and integrations
  {
    INTEG_RE.lastIndex = 0;
    const hits: { name: string; start: number; end: number }[] = [];
    while ((m = INTEG_RE.exec(text))) hits.push({ name: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length });
    const bySentence = new Map<number, typeof hits>();
    for (const h of hits) {
      const b = sentenceOf(h.start);
      const list = bySentence.get(b.start) ?? [];
      list.push(h);
      bySentence.set(b.start, list);
    }
    for (const [start, list] of bySentence) {
      const b = sentenceOf(start);
      const sentence = text.slice(b.start, b.end);
      const hedged = HEDGE_RE.test(sentence) || RECOMMEND_RE.test(sentence);
      HEDGE_RE.lastIndex = 0;
      RECOMMEND_RE.lastIndex = 0;
      const names = unique(list.map((h) => h.name));
      const span = list[list.length - 1].end - list[0].start < 80 ? { start: list[0].start, end: list[list.length - 1].end } : { start: list[0].start, end: list[0].end };
      out.push({ span, key: "data_integrations", value: names.join(", "), title: "Integrations", confirmed: !hedged, reason: hedged ? "Mentioned with a hedge; not settled" : "Named" });
    }
  }

  // App platforms (mobile projects)
  if (projectType === "mobile") {
    APP_PLATFORMS_RE.lastIndex = 0;
    let best: { span: Span; value: string } | null = null;
    while ((m = APP_PLATFORMS_RE.exec(text))) {
      const raw = m[0].toLowerCase();
      const both = /android/.test(raw) && /ios|iphone|apple|both|dono/.test(raw);
      const value = both || /play store and app store|both/.test(raw) ? "Android + iOS" : /android first/.test(raw) ? "Android first (iOS later)" : /android|play store/.test(raw) ? "Android" : /pwa/.test(raw) ? "PWA" : "iOS";
      const cand = { span: { start: m.index, end: m.index + m[0].length }, value };
      if (!best || (value === "Android + iOS" && best.value !== "Android + iOS")) best = cand;
    }
    if (best) out.push({ span: best.span, key: "app_platforms", value: best.value, title: "App platforms", confirmed: true, reason: "Platforms named" });
  }

  // Brand deliverables (brand projects)
  if (projectType === "brand") {
    BRAND_RE.lastIndex = 0;
    const hits: { name: string; start: number; end: number }[] = [];
    while ((m = BRAND_RE.exec(text))) hits.push({ name: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length });
    if (hits.length) {
      const first = sentenceOf(hits[0].start);
      const inFirst = hits.filter((h) => h.start >= first.start && h.end <= first.end);
      const names = unique(hits.map((h) => h.name));
      const span = inFirst.length > 1 && inFirst[inFirst.length - 1].end - inFirst[0].start < 160 ? { start: inFirst[0].start, end: inFirst[inFirst.length - 1].end } : { start: hits[0].start, end: hits[0].end };
      out.push({ span, key: "brand_deliverables", value: names.join(", "), title: "Brand deliverables", confirmed: true, reason: "Deliverables named" });
    }
  }

  // Content deliverables (content projects)
  if (projectType === "content") {
    CONTENT_RE.lastIndex = 0;
    const hits: { text: string; start: number; end: number }[] = [];
    while ((m = CONTENT_RE.exec(text))) {
      const noun = m[2].toLowerCase();
      if (!m[1] && /^(?:posts?|videos?|emails?|descriptions?|blogs?)$/.test(noun)) continue; // too generic without a count
      hits.push({ text: `${m[1] ? `${m[1]} ` : ""}${noun}${m[3] ? ` (${m[3]} words)` : ""}`, start: m.index, end: m.index + m[0].length });
    }
    if (hits.length) {
      const first = sentenceOf(hits[0].start);
      const inFirst = hits.filter((h) => h.start >= first.start && h.end <= first.end);
      const span = inFirst.length > 1 && inFirst[inFirst.length - 1].end - inFirst[0].start < 160 ? { start: inFirst[0].start, end: inFirst[inFirst.length - 1].end } : { start: hits[0].start, end: hits[0].end };
      out.push({ span, key: "content_deliverables", value: unique(hits.map((h) => h.text)).join(", "), title: "Content deliverables", confirmed: true, reason: "Deliverables named" });
    }
  }

  // Legal pages
  {
    LEGAL_RE.lastIndex = 0;
    const hits: { name: string; start: number; end: number }[] = [];
    while ((m = LEGAL_RE.exec(text))) hits.push({ name: m[1].toLowerCase(), start: m.index, end: m.index + m[0].length });
    if (hits.length) {
      const first = sentenceOf(hits[0].start);
      const inFirst = hits.filter((h) => h.start >= first.start && h.end <= first.end);
      const span = inFirst.length > 1 && inFirst[inFirst.length - 1].end - inFirst[0].start < 120 ? { start: inFirst[0].start, end: inFirst[inFirst.length - 1].end } : { start: hits[0].start, end: hits[0].end };
      out.push({ span, key: "legal_pages", value: unique(hits.map((h) => h.name)).join(", "), title: "Legal pages", confirmed: true, reason: "Pages named" });
    }
  }

  // Design references by name ("like Swiggy", "zomato jaisa look")
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text))) {
    const name = (m[1] ?? m[2] ?? "").trim();
    if (!name) continue;
    const ok = REF_BRANDS_RE.test(name) || (/^[A-Z]/.test(name) && !REF_STOP.has(name.toLowerCase()) && !/^\[/.test(name));
    if (!ok) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 25);
    const before = text.slice(Math.max(0, m.index - 12), m.index);
    if (/^\s*(?:toh\s+|to\s+)?(?:nahi|nhi|not)\b/i.test(after) || /\b(?:not|nahi|nothing)\s*$/i.test(before)) continue;
    const span = { start: m.index, end: m.index + m[0].length };
    if (overlaps(span)) continue;
    out.push({ span, key: "design_refs", value: name, title: "Design reference", confirmed: true, reason: "Named reference" });
    break;
  }

  DOMAIN_RE.lastIndex = 0;
  if ((m = DOMAIN_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    out.push({ span, key: "domain_hosting", value: "Client already has domain/hosting", title: "Domain and hosting", confirmed: true, reason: "Ownership stated" });
  } else {
    DOMAIN_NEED_RE.lastIndex = 0;
    if ((m = DOMAIN_NEED_RE.exec(text))) {
      const span = { start: m.index, end: m.index + m[0].length };
      out.push({ span, key: "domain_hosting", value: "Builder to set up domain/hosting", title: "Domain and hosting", confirmed: true, reason: "Set-up requested" });
    }
  }

  REVISION_RE.lastIndex = 0;
  if ((m = REVISION_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    const n = m[1].toLowerCase();
    const vague = ["unlimited", "multiple", "few"].includes(n);
    out.push({ span, key: "revisions", value: `${m[1]} revision round${n === "1" || n === "one" || n === "ek" ? "" : "s"}`, title: "Revisions", confirmed: !vague, reason: vague ? "A count is needed, not \"" + m[1] + "\"" : "Count stated" });
  }

  PAYMENT_RE.lastIndex = 0;
  if ((m = PAYMENT_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    const vague = /^(?:milestones?|installments?|instalments?)$/i.test(m[0]);
    out.push({ span, key: "payment_schedule", value: m[0], title: "Payment terms", confirmed: !vague, reason: vague ? "Terms mentioned but not defined" : "Terms stated" });
  }

  MAINT_RE.lastIndex = 0;
  if ((m = MAINT_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    const sb = sentenceOf(m.index);
    const sentence = text.slice(sb.start, sb.end);
    const asked = text[sb.end] === "?" || /\b(?:tell (?:us|me)|let (?:us|me) know|what about|how much|kitna|charges?|cost|rate|quote|batao|bataiye|options?)\b/i.test(sentence);
    const self = /yourself|ourselves|myself|in-?house|khud|on my own|on our own|we(?:'ll| will)|i(?:'ll| will)/i.test(m[0]);
    if (asked && !self) {
      out.push({ span, key: "maintenance", value: m[0], title: "Maintenance", confirmed: false, reason: "Asked about, not decided" });
    } else {
      const dur = m[0].match(/\b(a|an|one|ek|six|\d+)\s*(year|years|month|months|saal|mahine)\b/i);
      const value = self ? "Client maintains the site" : dur ? `Support for ${/^(?:a|an|one|ek)$/i.test(dur[1]) ? "1" : dur[1]} ${/year|saal/i.test(dur[2]) ? "year(s)" : "month(s)"}` : "Ongoing maintenance wanted";
      out.push({ span, key: "maintenance", value, title: "Maintenance", confirmed: true, reason: "Stated" });
    }
  }

  MOBILE_RE.lastIndex = 0;
  if ((m = MOBILE_RE.exec(text))) {
    const span = { start: m.index, end: m.index + m[0].length };
    out.push({ span, key: "mobile", value: "Responsive / mobile-friendly", title: "Mobile", confirmed: true, reason: "Stated" });
  }

  return out;
}
