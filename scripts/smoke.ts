/* Quick engine smoke run: `npx tsx scripts/smoke.ts [text]` */
import { review, renderQuestions, renderBriefMarkdown, GROUPS } from "../lib/engine/review";

const samples: Record<string, string> = {
  cafe:
    "Hi Ravi, we're opening a cafe in Pune. Need a modern website quickly, something like bluetokai.com. Pages: home, menu, about, contact (maybe gallery). We'll send photos and the menu. Online ordering would be great if possible. Budget around 15k. Needs to be live before our opening on 20 Dec. Call me on 98765 43210. Thanks, Suresh",
  brief: "Build a modern website quickly",
  salon: "Bhai ek simple website chahiye salon ke liye, jaldi se, budget zyada nahi hai, photos hum de denge. Login nahi chahiye.",
  gym: "I need a small brochure-style website for my gym in Bhopal. Core pages: Home, About, Membership & Pricing, Classes, Contact with Google Map and enquiry form. No blog needed. CMS so I can edit prices myself. Budget is ₹25,000 fixed. Two rounds of revisions. Should be live by 15 January. We already have the logo and photos.",
};

const arg = process.argv.slice(2).join(" ");
const text = samples[arg] ?? (arg || samples.cafe);
const now = new Date("2026-12-06T00:00:00Z");
const r = review(text, { projectType: "website" }, now);

console.log("language:", r.meta.language, "| mode:", r.meta.mode, "| masked:", r.meta.maskedEntities, "| drops:", r.meta.drops, "| downgrades:", r.meta.downgrades, "| ms:", r.meta.ms);
console.log("\nPOINTS");
for (const p of r.points) {
  console.log(`  [${p.label.toUpperCase().padEnd(9)}] ${(p.key ?? "-").padEnd(16)} ${p.title.padEnd(34)} value=${JSON.stringify(p.value)} quote=${JSON.stringify(p.quote)} span=${p.span ? `${p.span.start}-${p.span.end}` : "-"} (${p.match}) :: ${p.reason}`);
}
console.log("\nGATE LOG");
for (const l of r.meta.gateLog) console.log(`  ${l.outcome}: ${l.candidate} :: ${l.reason}`);
console.log("\nQUESTIONS (whatsapp)\n" + renderQuestions(r.questions, "whatsapp", 7, r.meta.language));
console.log("\nBRIEF\n" + renderBriefMarkdown(r.brief, GROUPS));
