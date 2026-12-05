import { describe, expect, it } from "vitest";

import { sampleClearPose } from "./clear-motion";

describe("Pixi plate clear motion", () => {
  it("matches the original SVG clear keyframes", () => {
    expect(sampleClearPose(0, false)).toEqual({ scale: 1, rotationDegrees: 0, alpha: 1 });
    expect(sampleClearPose(.3, false)).toEqual({ scale: 1.08, rotationDegrees: -7, alpha: 1 });
    expect(sampleClearPose(1, false)).toEqual({ scale: .15, rotationDegrees: 160, alpha: 0 });
    const middle = sampleClearPose(.65, false);
    expect(middle.scale).toBeCloseTo(.615);
    expect(middle.rotationDegrees).toBeCloseTo(76.5);
    expect(middle.alpha).toBeCloseTo(.5);
  });

  it("honors reduced motion and does not leave a stale clear transform", () => {
    expect(sampleClearPose(.65, true)).toEqual(sampleClearPose(0, false));
    expect(sampleClearPose(1, true)).toEqual(sampleClearPose(0, false));
    expect(sampleClearPose(-1, false)).toEqual(sampleClearPose(0, false));
    expect(sampleClearPose(2, false)).toEqual(sampleClearPose(1, false));
  });
});
