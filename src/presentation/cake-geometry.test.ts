import { describe, expect, it } from "vitest";
import {
  CAKE_CENTER, CAKE_HEIGHT, CAKE_RADIUS, SECTOR_COUNT, CAKE_Y_SCALE,
  groupCakeSegments, visibleSectors, sectorPath, segmentInterval, visibleOuterArcs,
  visibleCutFaces, projectCakePoint, materialHeight, creamWallPath, wallPath,
  type CakeSector,
} from "./cake-geometry";

describe("cake render geometry", () => {
  it("keeps hidden incoming slices at their original sector indexes", () => {
    const slices = ["lemon", "lemon", "mint", "mint"].map((cakeTypeId) => ({
      cakeTypeId: cakeTypeId as "lemon" | "mint",
    }));
    expect(visibleSectors(slices, new Set([1]))).toEqual(["lemon", null, "mint", "mint", null, null]);
  });

  it("joins adjacent matching slices without crossing a hole or another flavor", () => {
    expect(groupCakeSegments(["lemon", "lemon", null, "mint", "lemon", null])).toEqual([
      { flavor: "lemon", startIndex: 0, count: 2 },
      { flavor: "mint", startIndex: 3, count: 1 },
      { flavor: "lemon", startIndex: 4, count: 1 },
    ]);
  });

  it("joins a flavor across the cyclic boundary", () => {
    expect(groupCakeSegments(["mint", null, null, "lemon", "mint", "mint"])).toEqual([
      { flavor: "lemon", startIndex: 3, count: 1 },
      { flavor: "mint", startIndex: 4, count: 3 },
    ]);
  });

  it("covers every occupied sector exactly once for every two-flavor occupancy pattern", () => {
    const states: CakeSector[] = [null, "lemon", "mint"];
    for (let pattern = 0; pattern < states.length ** SECTOR_COUNT; pattern += 1) {
      const sectors = Array.from({ length: SECTOR_COUNT }, (_, index) =>
        states[Math.floor(pattern / states.length ** index) % states.length]);
      const reconstructed: CakeSector[] = Array(SECTOR_COUNT).fill(null);
      for (const segment of groupCakeSegments(sectors)) {
        for (let index = 0; index < segment.count; index += 1) {
          const position = (segment.startIndex + index) % SECTOR_COUNT;
          expect(reconstructed[position]).toBeNull();
          reconstructed[position] = segment.flavor;
        }
        if (segment.count !== SECTOR_COUNT) {
          expect(sectors[(segment.startIndex + SECTOR_COUNT - 1) % SECTOR_COUNT]).not.toBe(segment.flavor);
          expect(sectors[(segment.startIndex + segment.count) % SECTOR_COUNT]).not.toBe(segment.flavor);
        }
      }
      expect(reconstructed).toEqual(sectors);
    }
  });

  it("renders a full circle as two arcs with no exposed radial wall", () => {
    const sectors = Array<CakeSector>(6).fill("strawberry");
    const [segment] = groupCakeSegments(sectors);
    expect(segment.count).toBe(6);
    expect(sectorPath(segmentInterval(segment, 0)).match(/A/g)).toHaveLength(2);
    for (let angle = 0; angle < 360; angle += 5) {
      expect(visibleCutFaces(sectors, angle)).toEqual([]);
    }
  });

  it("never exposes a cut wall where two occupied flavors meet", () => {
    const sectors: CakeSector[] = ["mint", "lemon", "mint", "lemon", "mint", "lemon"];
    for (let angle = 0; angle < 360; angle += 5) {
      expect(visibleCutFaces(sectors, angle)).toEqual([]);
    }
  });

  it("shows either exposed side when rotating a single portion", () => {
    const sectors: CakeSector[] = ["mint", null, null, null, null, null];
    expect(visibleCutFaces(sectors, 0)).toHaveLength(2);
    expect(visibleCutFaces(sectors, 180)).toHaveLength(0);
    expect(visibleCutFaces(sectors, 90)).toHaveLength(1);
    expect(visibleCutFaces(sectors, 270)).toHaveLength(1);
  });

  it("clips the outer wall to the visible front semicircle across wraps", () => {
    expect(visibleOuterArcs({ start: -60, end: 240 })).toEqual([{ start: 0, end: 180 }]);
    expect(visibleOuterArcs({ start: 300, end: 420 })).toEqual([{ start: 360, end: 420 }]);
    expect(visibleOuterArcs({ start: 170, end: 370 })).toEqual([{ start: 170, end: 180 }, { start: 360, end: 370 }]);
    expect(visibleOuterArcs({ start: 180, end: 360 })).toEqual([]);
  });

  it("projects exact sector centers and preserves vertical height", () => {
    const bottom = projectCakePoint(90);
    const top = projectCakePoint(90, CAKE_RADIUS, CAKE_HEIGHT);
    expect(bottom.x).toBeCloseTo(CAKE_CENTER.x);
    expect(bottom.y).toBeCloseTo(CAKE_CENTER.y + CAKE_RADIUS * CAKE_Y_SCALE);
    expect(bottom.y - top.y).toBeCloseTo(CAKE_HEIGHT);
    expect(projectCakePoint(270, 0, CAKE_HEIGHT)).toEqual({ x: CAKE_CENTER.x, y: CAKE_CENTER.y - CAKE_HEIGHT });
  });

  it("preserves the geometry and material pattern after complete rotations", () => {
    const [segment] = groupCakeSegments(["mint", "mint", null, null, null, null]);
    for (const angle of [-721, -90, 0, 90, 359, 720]) {
      const interval = segmentInterval(segment, angle);
      expect(sectorPath(interval)).toBe(sectorPath(segmentInterval(segment, angle + 360)));
      expect(materialHeight(30 + angle, angle, 7)).toBeCloseTo(materialHeight(30 + angle + 360, angle + 360, 7));
    }
  });

  it("keeps material imperfections bounded and wall paths finite at every orientation", () => {
    for (let angle = 0; angle < 360; angle += 1) {
      expect(Math.abs(materialHeight(angle, 17, 7) - 7)).toBeLessThanOrEqual(.501);
      const arcs = visibleOuterArcs({ start: angle, end: angle + 240 });
      for (const arc of arcs) {
        expect(arc.end - arc.start).toBeGreaterThan(0);
        expect(arc.end - arc.start).toBeLessThanOrEqual(180);
        expect(wallPath(arc, 0, CAKE_HEIGHT)).not.toMatch(/NaN|Infinity/);
        expect(creamWallPath(arc, angle)).not.toMatch(/NaN|Infinity/);
      }
    }
  });
});
