import { describe, expect, it } from "vitest";
import { commitmentProblem, sentenceAround } from "../lib/engine/commitment";
import { review } from "../lib/engine/review";

const NOW = new Date("2026-12-07T00:00:00Z");
const labelOf = (text: string, key: string, value?: RegExp, projectType: "website" | "mobile" = "website") => {
  const r = review(text, { projectType }, NOW);
  const p = r.points.find((p) => p.key === key && p.label !== "missing" && (!value || value.test(`${p.value} ${p.quote}`)));
  return p ? { label: p.label, reason: p.reason, quote: p.quote } : null;
};

describe("gate 3: a specific value is not a commitment when", () => {
  it("the client takes it back in the next sentence", () => {
    const p = labelOf("Launch by 10 March. Actually scratch that, the date is not fixed, maybe April.", "launch_date", /10 Mar/);
    expect(p?.label).toBe("unclear");
    expect(p?.reason).toMatch(/takes this back/);
  });

  it("the value belonged to an earlier project", () => {
    const p = labelOf("Deadline 15 Jan was for the old project. For this one no deadline yet.", "launch_date");
    expect(p?.label).toBe("unclear");
  });

  it("it is a quote from someone else", () => {
    const p = labelOf("Budget is NOT 50k, that was the old quote. We have not decided the budget yet.", "budget");
    expect(p?.label).toBe("unclear");
  });

  it("it depends on a condition", () => {
    const p = labelOf("If the budget allows, we could add a blog and online payments.", "features", /blog/i);
    expect(p?.label).toBe("unclear");
    expect(p?.reason).toMatch(/condition/);
  });

  it("the client asks instead of deciding", () => {
    expect(labelOf("Should we have a login?", "features")?.label).toBe("unclear");
    expect(labelOf("Text - can you write it? we're bad at it.", "copy_owner")?.label).toBe("unclear");
  });

  it("the sentence describes someone else's site", () => {
    const p = labelOf("My competitor's site has 12 pages and a shop. I just want something simple.", "pages");
    expect(p?.label).toBe("unclear");
    expect(p?.reason).toMatch(/someone else/);
  });

  it("the client says they are not sure", () => {
    expect(labelOf("We have a logo already? not sure, will check.", "images_owner")?.label).toBe("unclear");
    expect(labelOf("We'd prefer React but open to suggestions.", "platform")?.label).toBe("unclear");
  });

  it("the date is a soft target", () => {
    const p = labelOf("Timeline: ideally before 15 Feb when we have a client event, but not a hard deadline.", "launch_date");
    expect(p?.label).toBe("unclear");
  });

  it("an exclusion is deferred rather than decided", () => {
    const p = labelOf("We don't need a blog right now but maybe later we will want one.", "features");
    expect(p?.label).toBe("unclear");
  });

  it("an old site on another platform is mentioned", () => {
    const p = labelOf("Purani site Wix pe thi, uski zaroorat nahi, naya banao.", "platform");
    expect(p === null || p.label === "unclear").toBe(true);
  });
});

describe("gate 3 leaves a plain commitment alone", () => {
  it("keeps a stated budget and date", () => {
    expect(labelOf("Budget Rs 40,000. Launch by 31 March.", "budget")?.label).toBe("confirmed");
    expect(labelOf("Budget Rs 40,000. Launch by 31 March.", "launch_date")?.label).toBe("confirmed");
  });

  it("does not treat a closing question as a question about everything before it", () => {
    const text = "pages home about courses contact, we will send content in 2 days, how much u charge?? hosting we dont have";
    expect(labelOf(text, "copy_owner")?.label).toBe("confirmed");
  });

  it("reads a condition only in the clause it belongs to", () => {
    const text = "retailers ka login ho aur hum admin honge, payment gateway nahi chahiye, excel se data import ho sake to acha rahega";
    expect(labelOf(text, "features", /login/i)?.label).toBe("confirmed");
    expect(labelOf(text, "features", /payment/i)?.label).toBe("confirmed");
  });

  it("defers only the clause that is deferred", () => {
    const text = "Android only for now; iOS maybe in phase 2.";
    expect(labelOf(text, "app_platforms", /android/i, "mobile")?.label).toBe("confirmed");
  });

  it("keeps an exclusion that mentions someone else's site", () => {
    const p = labelOf("My cousin's site has a blog but I don't need a blog.", "features", /don't need/);
    expect(p?.label).toBe("confirmed");
    expect(p?.quote).toMatch(/don't need a blog/);
  });

  it("ignores 'let me know if you have questions'", () => {
    expect(labelOf("Budget Rs 20,000. Let me know if you have any questions.", "budget")?.label).toBe("confirmed");
  });
});

describe("sentenceAround", () => {
  it("cuts at sentence ends and clause marks", () => {
    const text = "Budget Rs 20,000, maybe more. Launch 10 March? Not sure.";
    const ctx = sentenceAround(text, { start: text.indexOf("20,000"), end: text.indexOf("20,000") + 6 });
    expect(ctx.sentence).toBe("Budget Rs 20,000, maybe more.");
    expect(ctx.clause).toBe("Budget Rs 20,000");
    expect(ctx.next.trim()).toBe("Launch 10 March?");
    expect(ctx.isQuestion).toBe(false);
    const q = sentenceAround(text, { start: text.indexOf("10 March"), end: text.indexOf("10 March") + 8 });
    expect(q.isQuestion).toBe(true);
  });

  it("returns null for a settled sentence", () => {
    const text = "We own the domain and will pay for hosting.";
    expect(commitmentProblem(text, { start: 0, end: text.length }, "domain_hosting")).toBeNull();
  });
});
