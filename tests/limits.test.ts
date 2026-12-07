import { beforeEach, describe, expect, it } from "vitest";
import { MODEL_CALLS_PER_MINUTE, rateLimited, reserveModelCall, resetModelBudget } from "../lib/server/limits";

describe("shared model budget", () => {
  beforeEach(() => resetModelBudget());

  it("allows the configured number of model calls a minute, then refuses", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < MODEL_CALLS_PER_MINUTE; i++) expect(reserveModelCall(t0 + i)).toBe(true);
    expect(reserveModelCall(t0 + MODEL_CALLS_PER_MINUTE)).toBe(false);
  });

  it("frees the budget as the minute rolls over", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < MODEL_CALLS_PER_MINUTE; i++) reserveModelCall(t0);
    expect(reserveModelCall(t0 + 59_000)).toBe(false);
    expect(reserveModelCall(t0 + 61_000)).toBe(true);
  });

  it("keeps the per-IP limit separate from the model budget", () => {
    for (let i = 0; i < MODEL_CALLS_PER_MINUTE; i++) reserveModelCall(5_000_000);
    expect(rateLimited("ip-a", 5_000_000)).toBe(false);
  });
});
