import { describe, expect, it } from "vitest";
import { applyGates } from "../lib/engine/gates";
import type { Candidate } from "../lib/engine/types";

const text = "Hi, we're opening a cafe in Pune. Need a modern website quickly. Budget around 15k. Live before 20 Dec. No blog needed. Rs 2,000 for hosting.";
const idGen = () => `p${Math.random().toString(36).slice(2, 7)}`;
const opts = { language: "en" as const, idGen, now: new Date("2026-12-06T00:00:00Z") };

function cand(partial: Partial<Candidate> & Pick<Candidate, "key" | "quote">): Candidate {
  return { title: partial.key ?? "x", value: partial.quote, label: "confirmed", source: "model", ...partial };
}

describe("Gate 1: provenance", () => {
  it("drops a candidate whose quote is not in the request", () => {
    const r = applyGates([cand({ key: "features", quote: "online ordering with Razorpay", value: "Online ordering" })], text, opts);
    expect(r.points).toHaveLength(0);
    expect(r.drops).toBe(1);
    expect(r.log[0].outcome).toBe("dropped");
  });

  it("replaces the model's quote with the real substring", () => {
    const r = applyGates([cand({ key: "business", quote: "opening a cafe in pune", value: "cafe in Pune" })], text, opts);
    expect(r.points[0].quote).toBe("opening a cafe in Pune");
    expect(r.points[0].match).not.toBe("none");
  });
});

describe("Gate 2: specificity", () => {
  it("downgrades a budget without a currency", () => {
    const r = applyGates([cand({ key: "budget", quote: "around 15k", value: "15,000" })], text, opts);
    expect(r.points[0].label).toBe("unclear");
    expect(r.points[0].meta?.amount).toBe(15000);
    expect(r.points[0].meta?.currency).toBe("unknown");
  });

  it("confirms a budget with a currency and no hedge", () => {
    const r = applyGates([cand({ key: "budget", quote: "Rs 2,000", value: "₹2,000" })], text, opts);
    expect(r.points[0].label).toBe("confirmed");
  });

  it("downgrades a vague-only value", () => {
    const r = applyGates([cand({ key: "design_refs", quote: "modern", value: "modern" })], text, opts);
    expect(r.points[0].label).toBe("unclear");
  });

  it("downgrades a launch date that is only a speed word", () => {
    const r = applyGates([cand({ key: "launch_date", quote: "quickly", value: "quickly" })], text, opts);
    expect(r.points[0].label).toBe("unclear");
  });

  it("confirms an absolute launch date", () => {
    const r = applyGates([cand({ key: "launch_date", quote: "before 20 Dec", value: "20 Dec" })], text, opts);
    expect(r.points[0].label).toBe("confirmed");
    expect(r.points[0].meta?.date).toBe("2026-12-20");
  });

  it("requires a negation in the quote for an exclusion", () => {
    const ok = applyGates([cand({ key: "features", quote: "No blog needed", value: "blog", exclusion: true })], text, opts);
    expect(ok.points[0].label).toBe("confirmed");
    expect(ok.points[0].meta?.exclusion).toBe(true);
    const bad = applyGates([cand({ key: "features", quote: "modern website", value: "blog", exclusion: true })], text, opts);
    expect(bad.points.length === 0 || bad.points[0].label !== "confirmed").toBe(true);
  });

  it("never promotes a model 'unclear' to confirmed", () => {
    const r = applyGates([cand({ key: "budget", quote: "Rs 2,000", value: "₹2,000", label: "unclear" })], text, opts);
    expect(r.points[0].label).toBe("unclear");
  });
});

describe("merging code and model points", () => {
  const req = "Bakery ke liye ek page ki website chahiye, menu aur location bas. First batch needed by 15 January.";
  it("drops a model point that re-files the code extractor's words under another decision", () => {
    const r = applyGates(
      [
        cand({ key: "pages", quote: "menu aur location", value: "menu, location", source: "lexicon" }),
        cand({ key: "features", quote: "menu aur location bas", value: "menu, location" }),
        cand({ key: "launch_date", quote: "15 January", value: "15 Jan 2027", source: "lexicon" }),
        cand({ key: "content_deadline", quote: "First batch needed by 15 January.", value: "15 January" }),
      ],
      req,
      opts,
    );
    expect(r.points.map((p) => p.key).sort()).toEqual(["launch_date", "pages"]);
    expect(r.log.filter((l) => l.outcome === "merged")).toHaveLength(2);
  });

  it("drops the model's 'gallery page' when the code already has 'maybe gallery' as a feature", () => {
    const t = "Pages: home, menu, about, contact (maybe gallery).";
    const r = applyGates(
      [
        cand({ key: "features", quote: "maybe gallery", value: "Gallery", label: "unclear", source: "lexicon" }),
        cand({ key: "pages", quote: "(maybe gallery)", value: "gallery", label: "unclear" }),
      ],
      t,
      opts,
    );
    expect(r.points.map((p) => p.key)).toEqual(["features"]);
  });

  it("keeps a model point on the same words when it adds a different value", () => {
    const t = "Shopify store with Razorpay payments.";
    const r = applyGates(
      [
        cand({ key: "platform", quote: "Shopify", value: "Shopify", source: "lexicon" }),
        cand({ key: "data_integrations", quote: "Shopify store with Razorpay payments", value: "Razorpay" }),
      ],
      t,
      opts,
    );
    expect(r.points.map((p) => p.key).sort()).toEqual(["data_integrations", "platform"]);
  });
});

describe("design references and masked values", () => {
  it("downgrades a model design direction that names nothing", () => {
    const t = "Design should look professional, no flashiness. Something like bluetokai.com would be nice.";
    const r = applyGates(
      [
        cand({ key: "design_refs", quote: "look professional, no flashiness", value: "Professional, no flashiness" }),
        cand({ key: "design_refs", quote: "Something like bluetokai.com", value: "bluetokai.com" }),
      ],
      t,
      opts,
    );
    expect(r.points.map((p) => p.label)).toEqual(["unclear", "confirmed"]);
  });
});
