import { describe, expect, it } from "vitest";

import { flightSpriteFrame } from "./flight-sprite-frames";

describe("concept flight sprite selection", () => {
  it("selects the closest cyclic view in the correct flavor row", () => {
    expect(flightSpriteFrame("strawberry", 0)).toEqual({ row: 0, column: 0 });
    expect(flightSpriteFrame("chocolate", 90)).toEqual({ row: 1, column: 1 });
    expect(flightSpriteFrame("strawberry", 180)).toEqual({ row: 0, column: 2 });
    expect(flightSpriteFrame("chocolate", -90)).toEqual({ row: 1, column: 3 });
    expect(flightSpriteFrame("chocolate", 359)).toEqual({ row: 1, column: 0 });
    expect(flightSpriteFrame("strawberry", 450)).toEqual({ row: 0, column: 1 });
  });
  it("leaves unillustrated flavors on the existing renderer", () => {
    for (const flavor of ["mint", "lemon", "blueberry", "orange"] as const) { expect(flightSpriteFrame(flavor, 90)).toBeNull(); }
    expect(flightSpriteFrame("strawberry", NaN)).toBeNull();
  });
});
