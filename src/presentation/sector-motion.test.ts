import { describe, expect, it } from "vitest";

import { CAKE_TYPES, type CakeTypeId, type Slice } from "../game/types";
import { positionedSectors, positionedSegments, SECTOR_COUNT, SECTOR_DEGREES, visibleSectors } from "./cake-geometry";
import { sortSlicesByType } from "./plate-geometry";
import { getArrivalMotion, getDepartureMotion, getOutgoingSectorIndexes, interpolateSectorOffsets } from "./sector-motion";

function slices(types: readonly CakeTypeId[]): Slice[] {
  return sortSlicesByType(types.map((cakeTypeId) => ({ cakeTypeId })));
}

function positions(wedges: ReturnType<typeof positionedSectors>) {
  return wedges.map(({ flavor, start, end }) => ({ flavor, start, end }));
}

function expectNonOverlapping(wedges: ReturnType<typeof positionedSectors>) {
  for (let index = 1; index < wedges.length; index++) {
    expect(wedges[index].start).toBeGreaterThanOrEqual(wedges[index - 1].end - 1e-7);
  }
  if (wedges.length > 0) {
    expect(wedges[wedges.length - 1].end - wedges[0].start).toBeLessThanOrEqual(360 + 1e-7);
  }
  expect(positionedSegments(wedges).reduce((sum, segment) => sum + segment.count, 0)).toBe(wedges.length);
}

describe("continuous sector motion", () => {
  it("preserves angular endpoints for all sorted cakes of up to six slices across three flavors", () => {
    const flavors = CAKE_TYPES.slice(0, 3);
    for (let count = 1; count <= SECTOR_COUNT; count++) {
      for (let first = 0; first <= count; first++) {
        for (let second = 0; second <= count - first; second++) {
          const third = count - first - second;
          const original = slices([
            ...Array<CakeTypeId>(first).fill(flavors[0]),
            ...Array<CakeTypeId>(second).fill(flavors[1]),
            ...Array<CakeTypeId>(third).fill(flavors[2]),
          ]);
          for (const flavor of flavors) {
            const matching = original.filter((slice) => slice.cakeTypeId === flavor).length;
            for (let transferCount = 1; transferCount <= matching; transferCount++) {
              const indexes = new Set(getOutgoingSectorIndexes(original, flavor, transferCount));
              const survivors = original.filter((_, index) => !indexes.has(index));
              const motion = getDepartureMotion(count, indexes);
              const sectors = visibleSectors(original, indexes);
              const start = positionedSectors(sectors, 0, interpolateSectorOffsets(motion, 0));
              const end = positionedSectors(sectors, 0, interpolateSectorOffsets(motion, 1));
              expect(positions(start)).toEqual(positions(positionedSectors(sectors, 0)));
              expect(positions(end)).toEqual(positions(positionedSectors(visibleSectors(survivors), 0)));
              for (const progress of [0, .25, .5, .75, 1]) {
                expectNonOverlapping(positionedSectors(sectors, 0, interpolateSectorOffsets(motion, progress)));
              }
              const arrival = getArrivalMotion(count, indexes);
              expect(positions(positionedSectors(sectors, 0, interpolateSectorOffsets(arrival, 0)))).toEqual(positions(end));
              expect(positions(positionedSectors(sectors, 0, interpolateSectorOffsets(arrival, 1)))).toEqual(positions(start));
              for (const progress of [0, .25, .5, .75, 1]) {
                expectNonOverlapping(positionedSectors(sectors, 0, interpolateSectorOffsets(arrival, progress)));
              }
            }
          }
        }
      }
    }
  });

  it("merges physically touching sectors even when their array indexes contain a hidden gap", () => {
    const original = slices(["lemon", "lemon", "lemon"]);
    const hidden = new Set([1]);
    const sectors = visibleSectors(original, hidden);
    const motion = getDepartureMotion(3, hidden);
    expect(positionedSegments(positionedSectors(sectors, 0, interpolateSectorOffsets(motion, .5)))).toHaveLength(2);
    const segments = positionedSegments(positionedSectors(sectors, 0, interpolateSectorOffsets(motion, 1)));
    expect(segments).toHaveLength(1);
    expect(segments[0].end - segments[0].start).toBe(2 * SECTOR_DEGREES);
  });
});
