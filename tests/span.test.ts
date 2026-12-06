import { describe, expect, it } from "vitest";
import { resolveSpan, similarity } from "../lib/engine/span";

const text = "We're opening a cafe in Pune. Need a modern website quickly, something like bluetokai.com. Budget around 15k.";

describe("resolveSpan", () => {
  it("finds an exact quote", () => {
    const r = resolveSpan("Budget around 15k", text)!;
    expect(r.method).toBe("exact");
    expect(text.slice(r.span.start, r.span.end)).toBe("Budget around 15k");
  });

  it("finds a quote that differs only in case and quotes", () => {
    const r = resolveSpan("we’re opening a cafe", text)!;
    expect(["exact", "normalised"]).toContain(r.method);
    expect(text.slice(r.span.start, r.span.end)).toBe("We're opening a cafe");
  });

  it("falls back to a fuzzy window for a near-miss and returns the real substring", () => {
    const r = resolveSpan("need a modern website quick", text)!;
    expect(r.method).toBe("fuzzy");
    expect(r.score).toBeGreaterThanOrEqual(0.85);
    expect(text.slice(r.span.start, r.span.end)).toMatch(/^Need a modern website quickly/);
  });

  it("rejects an invented quote", () => {
    expect(resolveSpan("needs online ordering and payments", text)).toBeNull();
    expect(resolveSpan("Pune cafe launch 20 December", text)).toBeNull();
  });

  it("does not match inside a word", () => {
    expect(resolveSpan("un", "A fun website")).toBeNull();
  });

  it("similarity is 1 for identical strings and 0 for unrelated ones", () => {
    expect(similarity("abc", "abc")).toBe(1);
    expect(similarity("abc", "xyz")).toBe(0);
  });
});
