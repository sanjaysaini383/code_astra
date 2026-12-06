import { describe, expect, it } from "vitest";
import { findFeatures, findNegations, findPageLists, findSimple, findUrls, moneyIsSpecific, parseDates, parseMoney } from "../lib/engine/parse";

const NOW = new Date("2026-12-06T00:00:00Z");

describe("parseMoney", () => {
  it("reads Indian shorthand and currency markers", () => {
    const cases: [string, number, string][] = [
      ["Budget around 15k", 15000, "unknown"],
      ["₹25,000 fixed", 25000, "INR"],
      ["Rs 1.5L max", 150000, "INR"],
      ["2 lakh rupees", 200000, "INR"],
      ["5000 rupaye", 5000, "INR"],
      ["USD 800", 800, "USD"],
    ];
    for (const [t, amount, currency] of cases) {
      const m = parseMoney(t);
      expect(m.length, t).toBeGreaterThan(0);
      expect(m[0].amount, t).toBe(amount);
      expect(m[0].currency, t).toBe(currency);
    }
  });

  it("keeps qualifiers and ranges", () => {
    const m = parseMoney("Budget is between 20-25k")[0];
    expect(m.range).toBe(true);
    expect(m.amount).toBe(20000);
    expect(m.amountMax).toBe(25000);
    expect(moneyIsSpecific(m).ok).toBe(false);
    const f = parseMoney("₹25,000 fixed")[0];
    expect(moneyIsSpecific(f).ok).toBe(true);
    const a = parseMoney("around ₹15,000")[0];
    expect(moneyIsSpecific(a).ok).toBe(false);
  });

  it("does not read a date or a page count as money", () => {
    expect(parseMoney("live by 20 Dec").filter((m) => m.amount === 20)).toHaveLength(0);
    expect(parseMoney("a 5 page website")).toHaveLength(0);
  });
});

describe("parseDates", () => {
  it("infers the year for a day-month date", () => {
    const d = parseDates("Should be live by 15 January.", NOW);
    expect(d[0].iso).toBe("2027-01-15");
    expect(d[0].raw).toBe("15 January");
    expect(d[0].relative).toBe(false);
  });

  it("marks relative dates and resolves them from now", () => {
    const d = parseDates("need it in 2 weeks", NOW);
    expect(d[0].relative).toBe(true);
    expect(d[0].iso).toBe("2026-12-20");
  });

  it("flags a start date", () => {
    const d = parseDates("We start on 10 Jan and want it live by 20 Feb", NOW);
    expect(d.find((x) => x.raw.startsWith("10"))?.startDate).toBe(true);
    expect(d.find((x) => x.raw.startsWith("20"))?.startDate).toBe(false);
  });

  it("reads Hinglish relative dates", () => {
    const d = parseDates("agle hafte tak chahiye", NOW);
    expect(d.length).toBeGreaterThan(0);
    expect(d[0].relative).toBe(true);
  });
});

describe("findUrls", () => {
  it("separates reference sites from other links", () => {
    const u = findUrls("something like bluetokai.com and our current site is www.oldsite.in");
    expect(u.map((x) => x.url)).toEqual(["bluetokai.com", "www.oldsite.in"]);
    expect(u[0].isReference).toBe(true);
  });
});

describe("findPageLists", () => {
  it("reads a labelled list and skips bracketed maybes", () => {
    const p = findPageLists("Pages: home, menu, about, contact (maybe gallery). Budget 15k.");
    expect(p[0].pages).toEqual(["home", "menu", "about", "contact"]);
  });
  it("stops the list at 'with'", () => {
    const p = findPageLists("Core pages: Home, About, Contact with Google Map and enquiry form.");
    expect(p[0].pages).toEqual(["home", "about", "contact"]);
  });
});

describe("findNegations and findFeatures", () => {
  it("reads an exclusion", () => {
    const n = findNegations("No blog needed. Login nahi chahiye.");
    expect(n.map((x) => x.term.toLowerCase())).toEqual(["blog", "login"]);
    expect(n.every((x) => x.key === "features")).toBe(true);
  });
  it("labels each feature with its own name and keeps hedged ones optional", () => {
    const text = "Contact with Google Map and enquiry form. CMS so I can edit prices. Online ordering would be great if possible.";
    const f = findFeatures(text, []);
    const byLabel = Object.fromEntries(f.map((x) => [x.label, x]));
    expect(byLabel["Google Maps"].optional).toBe(false);
    expect(byLabel["Contact form"].optional).toBe(false);
    expect(byLabel["Admin panel / CMS"].optional).toBe(false);
    expect(byLabel["Online ordering"].optional).toBe(true);
  });
  it("does not list a feature the client excluded", () => {
    const text = "No blog needed.";
    const f = findFeatures(text, findNegations(text));
    expect(f.find((x) => x.label === "Blog")).toBeUndefined();
  });
});

describe("findSimple", () => {
  it("reads business, city, responsibilities and revisions", () => {
    const s = findSimple("We're opening a cafe in Pune. We'll send photos and the menu. Two rounds of revisions. WordPress preferred.", "en");
    const keys = Object.fromEntries(s.map((x) => [x.key, x]));
    expect(keys.business.value).toBe("cafe in Pune");
    expect(keys.images_owner.confirmed).toBe(true);
    expect(keys.revisions.value).toMatch(/Two/);
    expect(keys.platform.value.toLowerCase()).toBe("wordpress");
  });
  it("reads a Hinglish business noun", () => {
    const s = findSimple("ek simple website chahiye salon ke liye", "hinglish");
    expect(s.find((x) => x.key === "business")?.value).toBe("salon");
  });
});
