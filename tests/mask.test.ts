import { describe, expect, it } from "vitest";
import { maskPII, mapPosition, restoreSpan, unmaskText } from "../lib/engine/mask";

describe("maskPII", () => {
  it("masks emails, phones and greeted names with numbered tokens", () => {
    const text = "Hi Ravi, call me on 98765 43210 or mail suresh@example.com. Thanks, Suresh";
    const { masked, table } = maskPII(text);
    expect(masked).not.toContain("98765");
    expect(masked).not.toContain("suresh@example.com");
    expect(masked).toContain("[PHONE_1]");
    expect(masked).toContain("[EMAIL_1]");
    expect(masked).toContain("[NAME_1]");
    expect(table.map((t) => t.kind).sort()).toEqual(["email", "name", "name", "phone"]);
  });

  it("keeps the text unchanged when there is nothing to mask", () => {
    const text = "Need a simple website for my cafe in Pune. Budget ₹15,000.";
    const { masked, table } = maskPII(text);
    expect(masked).toBe(text);
    expect(table).toHaveLength(0);
  });

  it("round-trips a span that sits after a masked entity", () => {
    const text = "Hi Ravi, we're opening a cafe in Pune. Budget around 15k.";
    const { masked, table } = maskPII(text);
    const i = masked.indexOf("around 15k");
    const span = restoreSpan({ start: i, end: i + "around 15k".length }, table);
    expect(text.slice(span.start, span.end)).toBe("around 15k");
  });

  it("snaps a position inside a token to the entity boundary", () => {
    const text = "Call 9876543210 today";
    const { masked, table } = maskPII(text);
    const tokenStart = masked.indexOf("[PHONE_1]");
    expect(mapPosition(tokenStart + 3, table, "start")).toBe(5);
    expect(mapPosition(tokenStart + 3, table, "end")).toBe(5 + "9876543210".length);
  });

  it("restores masked text exactly", () => {
    const text = "Dear Meena, mail anita@example.com or +91 98765 01234. Regards, Anita Verma";
    const { masked, table } = maskPII(text);
    expect(unmaskText(masked, table)).toBe(text);
  });

  it("does not treat common words after a greeting as names", () => {
    const { table } = maskPII("Hi there, hello team, I am looking for a developer.");
    expect(table.filter((t) => t.kind === "name")).toHaveLength(0);
  });
});
