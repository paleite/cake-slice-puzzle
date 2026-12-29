import { describe, expect, it } from "vitest";

import { getEffectBudget } from "./effects";
import { effectRandom } from "./pixi-effects";

describe("effect budget", () => {
  it("reduces particle counts for compact and disabled modes", () => {
    expect(getEffectBudget("full").crumbs).toBeGreaterThan(getEffectBudget("compact").crumbs);
    expect(getEffectBudget("compact").sparkles).toBeGreaterThan(0);
    expect(getEffectBudget("off")).toEqual({ crumbs: 0, sparkles: 0, rings: 0, comboSparkles: 0 });
  });
});

describe("effect randomness", () => {
  it("is deterministic for a seed and independent across salts", () => {
    const first = effectRandom(42, 3, 1);
    expect(effectRandom(42, 3, 1)).toBe(first);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(1);
    expect(effectRandom(42, 3, 2)).not.toBe(first);
    expect(effectRandom(43, 3, 1)).not.toBe(first);
  });
});
