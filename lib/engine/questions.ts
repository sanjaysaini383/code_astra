/** Stage 5b: questions ranked by what they unblock, merged per decision, capped for a first message. */
import { LEXICON, entryByKey, GROUPS } from "./knowledge";
import type { Blocks, Channel, Language, Point, Question } from "./types";

const BLOCK_RANK: Record<Blocks, number> = { quote: 0, start: 1, launch: 2, nice: 3 };
export const FIRST_MESSAGE_CAP = 7;

function lexiconQuestion(term: string): string | undefined {
  const t = term.toLowerCase();
  return LEXICON.find((e) => e.term.toLowerCase() === t)?.question;
}

function questionFor(points: Point[], language: Language): string {
  const key = points[0].key;
  const entry = entryByKey(key);
  const unclear = points.filter((p) => p.label === "unclear");
  const missing = points.find((p) => p.label === "missing");

  if (!unclear.length && missing) return missing.question ?? entry?.question ?? `Can you confirm: ${missing.title}?`;

  const vague = unclear.filter((p) => p.meta?.vagueTerm);
  const others = unclear.filter((p) => !p.meta?.vagueTerm);

  if (key === "design_refs" && vague.length) {
    const terms = vague.map((p) => `"${p.meta!.vagueTerm}"`).join(" and ");
    return language === "hinglish" || language === "hi"
      ? `${terms} ke liye, do websites bata sakte hain jo aapko pasand hain aur ek jo nahi?`
      : `For ${terms}, can you share two sites you like and one you do not?`;
  }
  if (key === "launch_date") {
    const term = vague[0]?.meta?.vagueTerm;
    const rel = others.find((p) => p.meta?.relative || p.meta?.date);
    if (rel?.meta?.date && rel.meta.relative) return `You wrote "${rel.quote}": is ${formatDate(rel.meta.date)} the date it must be live by?`;
    if (rel && !rel.meta?.relative) return `You mentioned "${rel.quote}": by which date must the site be live?`;
    if (term) return lexiconQuestion(term) ?? `For "${term}", what is the actual date it must be live by?`;
  }
  if (key === "budget") {
    const b = others.find((p) => p.meta?.amount);
    if (b?.meta) {
      const amt = b.meta.amount!;
      const cur = b.meta.currency;
      if (cur === "unknown") return `Is "${b.quote}" ₹${amt.toLocaleString("en-IN")}, and is it fixed or a ceiling?`;
      return `Is "${b.quote}" the total, and is it fixed or a ceiling?`;
    }
    const term = vague[0]?.meta?.vagueTerm;
    if (term) return lexiconQuestion(term) ?? "What budget do you have in mind, roughly?";
  }
  if (key === "features") {
    const opt = unclear.filter((p) => p.meta?.optional);
    if (opt.length) {
      const names = opt.map((p) => p.value ?? p.title).join(", ");
      return opt.length === 1
        ? `${names}: is it needed at launch, or can it come later? (you wrote "${opt[0].quote}")`
        : `${names}: which of these are needed at launch, and which can come later?`;
    }
  }
  if (key === "pages") {
    const term = vague[0]?.meta?.vagueTerm;
    if (term) return lexiconQuestion(term) ?? "Which pages exactly do you need?";
    const count = others.find((p) => /count/i.test(p.title));
    if (count) return `You mentioned ${count.quote}: which pages are they?`;
  }
  // generic: a lexicon question for the first vague term, else the point's own question, else the map question
  const first = unclear[0];
  if (first?.meta?.vagueTerm) return lexiconQuestion(first.meta.vagueTerm) ?? entry?.question ?? `Can you clarify "${first.quote}"?`;
  if (first?.question) return first.question;
  if (first?.quote) return `You wrote "${first.quote}": ${entry?.question ?? "can you confirm the details?"}`;
  return entry?.question ?? "Can you confirm this?";
}

function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function buildQuestions(points: Point[], language: Language, idGen: () => string): Question[] {
  const groups = new Map<string, Point[]>();
  for (const p of points) {
    if (p.label === "confirmed") continue;
    const k = p.key ?? `__${p.id}`;
    const list = groups.get(k) ?? [];
    list.push(p);
    groups.set(k, list);
  }
  const groupOrder = new Map(GROUPS.map((g, i) => [g.id, i]));
  const items: Question[] = [];
  for (const [k, list] of groups) {
    const entry = entryByKey(list[0].key);
    const blocks = entry?.blocks ?? list[0].blocks;
    const text = questionFor(list, language);
    items.push({
      id: idGen(),
      key: list[0].key,
      blocks,
      priority: 0,
      pointIds: list.map((p) => p.id),
      text: { whatsapp: text, email: text, markdown: entry ? `**${entry.label}.** ${text}` : text },
    });
    void k;
  }
  items.sort((a, b) => {
    const br = BLOCK_RANK[a.blocks] - BLOCK_RANK[b.blocks];
    if (br) return br;
    const ga = groupOrder.get(entryByKey(a.key)?.group ?? "scope") ?? 9;
    const gb = groupOrder.get(entryByKey(b.key)?.group ?? "scope") ?? 9;
    if (ga !== gb) return ga - gb;
    // a point the client mentioned (unclear) before one they did not (missing)
    const ua = points.some((p) => a.pointIds.includes(p.id) && p.label === "unclear") ? 0 : 1;
    const ub = points.some((p) => b.pointIds.includes(p.id) && p.label === "unclear") ? 0 : 1;
    return ua - ub;
  });
  items.forEach((q, i) => (q.priority = i + 1));
  return items;
}

export function renderQuestions(questions: Question[], channel: Channel, cap = FIRST_MESSAGE_CAP, language: Language = "en"): string {
  const list = cap > 0 ? questions.slice(0, cap) : questions;
  const hinglish = language === "hinglish";
  const lines = list.map((q, i) => `${i + 1}. ${q.text[channel]}`);
  if (channel === "whatsapp") {
    const intro = hinglish ? "Hi! Details ke liye thanks. Quote bhejne se pehle kuch quick questions:" : "Hi! Thanks for the details. A few quick questions before I send a quote:";
    const outro = hinglish ? "Aap jaise hi bata dein, main scope aur quote bhej dunga." : "Once I have these I will send the scope and quote.";
    return `${intro}\n\n${lines.join("\n")}\n\n${outro}`;
  }
  if (channel === "email") {
    const intro = "Hello,\n\nThank you for the brief. To prepare an accurate proposal, could you confirm the following?";
    const outro = "Once I have these answers I will send a scope and quote within a day.\n\nRegards";
    return `${intro}\n\n${lines.join("\n\n")}\n\n${outro}`;
  }
  return `## Questions for the client\n\n${lines.join("\n")}\n`;
}
