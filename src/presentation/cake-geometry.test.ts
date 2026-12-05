import { describe, expect, it } from "vitest";

import {
  CAKE_HEIGHT, CAKE_RADIUS, type CakeSector,
createCakeGeometry,
  groupCakeSegments, materialHeight, SECTOR_COUNT, segmentInterval,   visibleCutFaces, visibleOuterArcs,
visibleSectors, } from "./cake-geometry";
import { ART_ORIGIN, CENTER_WORLD_POSITION, createObjectProjection } from "./camera";

const projection = createObjectProjection(CENTER_WORLD_POSITION);
const { sectorPath, projectCakePoint, creamWallPath, wallPath } = createCakeGeometry(projection);
const facing = projection.cameraDirection;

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
      const reconstructed: CakeSector[] = Array<CakeSector>(SECTOR_COUNT).fill(null);
      const segments = groupCakeSegments(sectors);
      for (const segment of segments) {
        for (let index = 0; index < segment.count; index += 1) {
          const position = (segment.startIndex + index) % SECTOR_COUNT;
          expect(reconstructed[position]).toBeNull();
          reconstructed[position] = segment.flavor;
        }
      }
      for (const segment of segments.filter(candidateSegment => candidateSegment.count !== SECTOR_COUNT)) {
        expect(sectors[(segment.startIndex + SECTOR_COUNT - 1) % SECTOR_COUNT]).not.toBe(segment.flavor);
        expect(sectors[(segment.startIndex + segment.count) % SECTOR_COUNT]).not.toBe(segment.flavor);
      }
      expect(reconstructed).toEqual(sectors);
    }
  });

  it("renders a full circle without a center vertex or exposed radial wall", () => {
    const sectors = Array<CakeSector>(6).fill("strawberry");
    const [segment] = groupCakeSegments(sectors);
    expect(segment.count).toBe(6);
    expect(sectorPath(segmentInterval(segment, 0))).toBe(sectorPath(segmentInterval(segment, 113)));
    expect(sectorPath(segmentInterval(segment, 0))).not.toContain(`M${ART_ORIGIN.x.toFixed(4)} `);
    for (let angle = 0; angle < 360; angle += 5) {
      expect(visibleCutFaces(sectors, angle, facing)).toEqual([]);
    }
  });

  it("never exposes a cut wall where two occupied flavors meet", () => {
    const sectors: CakeSector[] = ["mint", "lemon", "mint", "lemon", "mint", "lemon"];
    for (let angle = 0; angle < 360; angle += 5) {
      expect(visibleCutFaces(sectors, angle, facing)).toEqual([]);
    }
  });

  it("shows either exposed side when rotating a single portion", () => {
    const sectors: CakeSector[] = ["mint", null, null, null, null, null];
    expect(visibleCutFaces(sectors, 0, facing)).toHaveLength(2);
    expect(visibleCutFaces(sectors, 180, facing)).toHaveLength(0);
    expect(visibleCutFaces(sectors, 90, facing)).toHaveLength(1);
    expect(visibleCutFaces(sectors, 270, facing)).toHaveLength(1);
  });

  it("clips the outer wall to true tangent rays, including angular wraps", () => {
    const halfAngle = Math.acos(CAKE_RADIUS / Math.hypot(facing.x, facing.y)) * 180 / Math.PI;
    const nearStart = 90 - halfAngle;
    const nearEnd = 90 + halfAngle;
    const [front] = visibleOuterArcs({ start: -60, end: 240 }, facing);
    expect(front.start).toBeCloseTo(nearStart);
    expect(front.end).toBeCloseTo(nearEnd);
    const [wrapped] = visibleOuterArcs({ start: 300, end: 420 }, facing);
    expect(wrapped.start).toBeCloseTo(360 + nearStart);
    expect(wrapped.end).toBe(420);
    expect(visibleOuterArcs({ start: 180, end: 360 }, facing)).toEqual([]);
  });

  it("projects height and radial coordinates through the shared pinhole camera", () => {
    const bottom = projectCakePoint(90);
    const top = projectCakePoint(90, CAKE_RADIUS, CAKE_HEIGHT);
    expect(bottom.x).toBeCloseTo(ART_ORIGIN.x);
    expect(bottom.y).toBeGreaterThan(ART_ORIGIN.y);
    expect(top.y).toBeLessThan(bottom.y);
    expect(top.depth).toBeLessThan(bottom.depth);
    expect(projectCakePoint(270, 0, 0)).toEqual(projection.project(0, 0, 0));
    expect(projectCakePoint(270, 0, CAKE_HEIGHT)).toEqual(projection.project(0, 0, CAKE_HEIGHT));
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
      const arcs = visibleOuterArcs({ start: angle, end: angle + 240 }, facing);
      for (const arc of arcs) {
        expect(arc.end - arc.start).toBeGreaterThan(0);
        expect(arc.end - arc.start).toBeLessThanOrEqual(180);
        expect(wallPath(arc, 0, CAKE_HEIGHT)).not.toMatch(/NaN|Infinity/);
        expect(creamWallPath(arc, angle)).not.toMatch(/NaN|Infinity/);
      }
    }
  });
});
