import { describe, expect, it } from "vitest";
import { FIRST_MESSAGE_CAP, TBC, recompute, renderBriefMarkdown, renderQuestions, review, GROUPS } from "../lib/engine/review";

const NOW = new Date("2026-12-06T00:00:00Z");
const CAFE =
  "Hi Ravi, we're opening a cafe in Pune. Need a modern website quickly, something like bluetokai.com. Pages: home, menu, about, contact (maybe gallery). We'll send photos and the menu. Online ordering would be great if possible. Budget around 15k. Needs to be live before our opening on 20 Dec. Call me on 98765 43210. Thanks, Suresh";

describe("review (code-only)", () => {
  const r = review(CAFE, { projectType: "website" }, NOW);
  const byKey = (k: string) => r.points.filter((p) => p.key === k);

  it("every non-missing point quotes an exact substring of the original text", () => {
    for (const p of r.points.filter((p) => p.label !== "missing")) {
      expect(p.span, p.title).not.toBeNull();
      expect(CAFE.slice(p.span!.start, p.span!.end)).toBe(p.quote);
    }
  });

  it("labels the obvious cases correctly", () => {
    expect(byKey("business").find((p) => p.label === "confirmed")?.value).toBe("cafe in Pune");
    expect(byKey("pages").find((p) => p.label === "confirmed")?.value).toBe("home, menu, about, contact");
    expect(byKey("budget")[0].label).toBe("unclear");
    expect(byKey("launch_date").find((p) => p.label === "confirmed")?.value).toBe("20 Dec 2026");
    expect(byKey("launch_date").find((p) => p.label === "confirmed")?.meta?.date).toBe("2026-12-20");
    expect(byKey("design_refs").map((p) => p.label).sort()).toEqual(["confirmed", "unclear"]);
    expect(byKey("features").every((p) => p.label === "unclear" && p.meta?.optional)).toBe(true);
    expect(byKey("features").map((p) => p.value).sort()).toEqual(["Gallery", "Online ordering"]);
  });

  it("masks the phone and both names before the model would see the text", () => {
    expect(r.meta.maskedEntities).toBe(3);
    expect(r.meta.mode).toBe("code-only");
  });

  it("lists Missing entries only for keys with no point", () => {
    const missing = r.points.filter((p) => p.label === "missing").map((p) => p.key);
    expect(missing).toContain("copy_owner");
    expect(missing).toContain("acceptance");
    expect(missing).not.toContain("budget");
    expect(missing).not.toContain("pages");
  });

  it("builds the brief from Confirmed only and marks the rest To be confirmed", () => {
    const f = (k: string) => r.brief.fields.find((x) => x.key === k)!;
    expect(f("budget").tbc).toBe(true);
    expect(f("budget").note).toContain("around 15k");
    expect(f("pages").value).toBe("home, menu, about, contact");
    expect(f("launch_date").value).toBe("20 Dec 2026");
    expect(r.brief.summary).toContain(TBC);
    const md = renderBriefMarkdown(r.brief, GROUPS);
    expect(md).toContain("# Project brief");
    expect(md).not.toMatch(/15,000/);
  });

  it("asks one question per decision, ranked by what it blocks, capped for a first message", () => {
    expect(r.questions.length).toBeGreaterThan(FIRST_MESSAGE_CAP);
    const keys = r.questions.map((q) => q.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(r.questions[0].blocks).toBe("quote");
    const text = renderQuestions(r.questions, "whatsapp", FIRST_MESSAGE_CAP, "en");
    expect(text.split("\n").filter((l) => /^\d+\. /.test(l))).toHaveLength(FIRST_MESSAGE_CAP);
    expect(text).toContain('"around 15k"');
  });

  it("the five-word request produces no Confirmed points", () => {
    const b = review("Build a modern website quickly", {}, NOW);
    expect(b.points.filter((p) => p.label === "confirmed")).toHaveLength(0);
    expect(b.points.filter((p) => p.label === "unclear").map((p) => p.quote).sort()).toEqual(["modern", "quickly"]);
    expect(b.brief.fields.every((f) => f.tbc)).toBe(true);
  });
});

describe("review with model candidates", () => {
  it("drops an invented model fact and keeps a grounded one", () => {
    const r = review(
      CAFE,
      {
        projectType: "website",
        modelName: "test",
        modelCandidates: [
          { key: "features", title: "Payments", value: "Razorpay", quote: "pay with Razorpay", label: "confirmed", source: "model" },
          { key: "copy_owner", title: "Copy", value: "Client", quote: "We'll send photos and the menu", label: "confirmed", source: "model" },
        ],
      },
      NOW,
    );
    expect(r.meta.mode).toBe("model");
    expect(r.meta.drops).toBe(1);
    expect(r.points.find((p) => p.value === "Razorpay")).toBeUndefined();
    expect(r.points.find((p) => p.key === "copy_owner" && p.label === "confirmed")).toBeDefined();
  });
});

describe("recompute after user edits", () => {
  it("relabelling the budget to Confirmed moves it into the brief and out of the questions", () => {
    const r = review(CAFE, { projectType: "website" }, NOW);
    const edited = r.points.map((p) => (p.key === "budget" ? { ...p, label: "confirmed" as const, value: "₹15,000", match: "user" as const } : p));
    const r2 = recompute(CAFE, edited, { projectType: "website" }, r);
    expect(r2.brief.fields.find((f) => f.key === "budget")?.value).toBe("₹15,000");
    expect(r2.questions.find((q) => q.key === "budget")).toBeUndefined();
  });

  it("deleting a point makes its decision Missing again", () => {
    const r = review(CAFE, { projectType: "website" }, NOW);
    const edited = r.points.filter((p) => p.key !== "pages");
    const r2 = recompute(CAFE, edited, { projectType: "website" }, r);
    expect(r2.points.find((p) => p.key === "pages")?.label).toBe("missing");
  });
});

describe("Hinglish and Hindi", () => {
  it("detects Hinglish and reads its vague terms and exclusions", () => {
    const r = review("Bhai ek simple website chahiye salon ke liye, jaldi se, budget zyada nahi hai, photos hum de denge. Login nahi chahiye.", {}, NOW);
    expect(r.meta.language).toBe("hinglish");
    expect(r.points.find((p) => p.key === "business")?.label).toBe("confirmed");
    expect(r.points.find((p) => p.key === "launch_date")?.quote).toBe("jaldi se");
    expect(r.brief.excluded.map((x) => x.label)).toEqual(["login"]);
    expect(renderQuestions(r.questions, "whatsapp", 7, "hinglish")).toMatch(/^Hi! Details ke liye thanks/);
  });

  it("detects Devanagari", () => {
    const r = review("मुझे अपने कैफे के लिए एक सिंपल वेबसाइट चाहिए, जल्दी। बजट ज़्यादा नहीं है।", {}, NOW);
    expect(r.meta.language).toBe("hi");
    expect(r.points.filter((p) => p.label === "unclear").length).toBeGreaterThan(0);
  });
});

describe("masked values", () => {
  it("restores a mask token inside a model value to the client's words", () => {
    const text = "Form submissions mail karo anil.ca@example.com par.";
    const r = review(text, {
      projectType: "website",
      language: "hinglish",
      modelCandidates: [{ key: "forms_delivery", title: "Forms", value: "[EMAIL_1]", quote: "mail karo [EMAIL_1]", label: "confirmed", source: "model" }],
      modelName: "test",
    });
    const p = r.points.find((x: { key: string | null }) => x.key === "forms_delivery");
    expect(p?.value).toBe("anil.ca@example.com");
    expect(p?.quote).toBe("mail karo anil.ca@example.com");
  });
});
