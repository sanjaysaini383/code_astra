import { describe, expect, it } from "vitest";
import { describeModelError } from "../lib/model/errors";
import { retryDelayMs } from "../lib/model/provider";

// The exact body Gemini returned on the live deployment on 7 Dec 2026.
const OVERLOADED =
  '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}';

describe("describeModelError", () => {
  it("never shows raw JSON for an overloaded model", () => {
    const text = describeModelError(OVERLOADED);
    expect(text).toMatch(/overloaded right now/);
    expect(text).not.toContain("{");
  });

  it("explains a rate limit and a timeout in plain words", () => {
    expect(describeModelError("429 RESOURCE_EXHAUSTED: Please retry in 32.7s")).toMatch(/rate-limited/);
    expect(describeModelError("Model call timed out after 20000 ms")).toMatch(/took too long/);
  });

  it("pulls the message out of an unknown JSON error and keeps it short", () => {
    const text = describeModelError('{"error":{"code":400,"message":"API key not valid. Please pass a valid API key."}}');
    expect(text).toContain("API key not valid");
    expect(text).not.toContain('"code"');
    expect(describeModelError("x".repeat(400)).length).toBeLessThan(200);
  });
});

describe("retryDelayMs", () => {
  it("waits briefly on an overloaded model instead of retrying into the same spike", () => {
    expect(retryDelayMs(OVERLOADED)).toBe(1500);
  });

  it("honours the delay a rate limit asks for", () => {
    const wait = retryDelayMs("429 Too Many Requests. Please retry in 32.7s");
    expect(wait).toBeGreaterThanOrEqual(33_200);
    expect(wait).toBeLessThan(33_300);
  });

  it("does not wait on other errors", () => {
    expect(retryDelayMs("Invalid JSON in model output")).toBe(0);
  });
});
