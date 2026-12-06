import { assert, describe, expect, it } from "vitest";

import { getAdjacentSlotIds, SLOT_LAYOUT } from "../game/geometry";
import { CAKE_TYPES } from "../game/types";
import { CAKE_HEIGHT, CAKE_RADIUS, createCakeGeometry, sectorBoundary, SECTOR_DEGREES } from "./cake-geometry";
import { BOARD_VIEWBOX, CENTER_WORLD_POSITION, createObjectProjection, getSlotWorldPosition, interpolateWorldPosition, type ObjectProjection } from "./camera";
import { flightEase, flightLift, flightSpinTo } from "./flight-motion";
import { flightSpriteAnchor, nearestFlightFrameIndex } from "./flight-sprite-frames";
import { getDirectionDegrees, normalizeAngle } from "./plate-geometry";
import { STEP_TIMING } from "./timing";

type Point = Readonly<{ x: number; y: number }>;
const candidateCounts = [4, 12, 24, 36, 48, 72, 96, 120, 144, 180, 240, 360, 720] as const;
const sampleHz = 120;
const timeSamples = Array.from({ length: Math.ceil(STEP_TIMING.transferMs * sampleHz / 1000) + 1 },
  (_, index) => Math.min(1, index * 1000 / (STEP_TIMING.transferMs * sampleHz)));
const centerProjection = createObjectProjection(CENTER_WORLD_POSITION);
const sectorCount = 360 / SECTOR_DEGREES;
const arcSegments = Math.ceil(SECTOR_DEGREES / 4);

// Corresponding material points on the same convex extruded wedge. Match the
// source renderer's max 4-degree circular sampling. Not a rasterized image;
// decoration, lighting, texture filtering, and alpha coverage are out of scope.
function body(projection: ObjectProjection, rotation: number, lift: number): Point[] {
  const { projectCakePoint } = createCakeGeometry(projection, lift);
  const start = sectorBoundary(0, rotation);
  const points: Point[] = [];
  for (const height of [0, CAKE_HEIGHT]) {
    for (let index = 0; index <= arcSegments; index++) {
      points.push(projectCakePoint(start + index * SECTOR_DEGREES / arcSegments, CAKE_RADIUS, height));
    }
    points.push(projectCakePoint(start, 0, height));
  }
  return points;
}

function relativeBody(projection: ObjectProjection, rotation: number, lift: number) {
  const anchor = flightSpriteAnchor(projection, rotation, lift);
  return {
    points: body(projection, rotation, lift).map(point => ({ x: point.x - anchor.x, y: point.y - anchor.y })),
    scale: anchor.scale,
  };
}

function scaledPoints(points: readonly Point[], scale: number): Point[] {
  return points.map(point => ({ x: point.x * scale, y: point.y * scale }));
}

function residuals(reference: readonly Point[], approximation: readonly Point[]): Point[] {
  return reference.map((point, index) => ({ x: approximation[index].x - point.x, y: approximation[index].y - point.y }));
}
function maxLength(points: readonly Point[]): number {
  let maximumSquared = 0;
  for (const { x, y } of points) { maximumSquared = Math.max(maximumSquared, x * x + y * y); }
  return Math.sqrt(maximumSquared);
}
function maxDifference(left: readonly Point[], right: readonly Point[]): number {
  let maximumSquared = 0;
  for (let index = 0; index < left.length; index++) {
    const x = left[index].x - right[index].x;
    const y = left[index].y - right[index].y;
    maximumSquared = Math.max(maximumSquared, x * x + y * y);
  }
  return Math.sqrt(maximumSquared);
}

// Perspective projection preserves convexity for geometry in front of the
// camera. Hulls of the sampled top/bottom body vertices approximate silhouettes
// without requiring a browser, a GPU, or a separately implemented art renderer.
function cross(origin: Point, left: Point, right: Point): number {
  return (left.x - origin.x) * (right.y - origin.y) - (left.y - origin.y) * (right.x - origin.x);
}
function convexHull(points: readonly Point[]): Point[] {
  const sorted = points.slice().sort((left, right) => left.x - right.x || left.y - right.y);
  function half(sequence: readonly Point[]): Point[] {
    const result: Point[] = [];
    for (const point of sequence) {
      while (result.length >= 2 && cross(result[result.length - 2], result[result.length - 1], point) <= 0) { result.pop(); }
      result.push(point);
    }
    return result;
  }
  return [...half(sorted).slice(0, -1), ...half(sorted.slice().reverse()).slice(0, -1)];
}
function area(polygon: readonly Point[]): number {
  return Math.abs(polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + point.x * next.y - point.y * next.x;
  }, 0)) / 2;
}
function intersectConvex(subject: readonly Point[], clip: readonly Point[]): Point[] {
  let output = subject.slice();
  for (let index = 0; index < clip.length && output.length > 0; index++) {
    const left = clip[index];
    const right = clip[(index + 1) % clip.length];
    const input = output;
    output = [];
    let previous = input[input.length - 1];
    let previousDistance = cross(left, right, previous);
    for (const point of input) {
      const distance = cross(left, right, point);
      const inside = distance >= 0;
      if (inside !== (previousDistance >= 0)) {
        const fraction = previousDistance / (previousDistance - distance);
        output.push({ x: previous.x + (point.x - previous.x) * fraction, y: previous.y + (point.y - previous.y) * fraction });
      }
      if (inside) { output.push(point); }
      previous = point;
      previousDistance = distance;
    }
  }
  return output;
}
function silhouetteIoU(referenceHull: readonly Point[], approximation: readonly Point[]): number {
  const approximateHull = convexHull(approximation);
  const intersection = area(intersectConvex(referenceHull, approximateHull));
  return Math.min(1, intersection / (area(referenceHull) + area(approximateHull) - intersection));
}

function distribution(values: number[]) {
  values.sort((left, right) => left - right);
  // Linear interpolation, not nearest rank, so the report is reproducible.
  const percentile = (fraction: number) => {
    const rank = (values.length - 1) * fraction;
    const lower = Math.floor(rank);
    return values[lower] + (values[Math.ceil(rank)] - values[lower]) * (rank - lower);
  };
  return { samples: values.length, min: values[0], p05: percentile(.05), p95: percentile(.95), p99: percentile(.99), max: values[values.length - 1] };
}
function candidate(frameCount: number) {
  return {
    frameCount,
    // Offline ideal, exactly registered center-camera frames; not the
    // existing hand-cut concept artwork.
    frames: Array.from({ length: frameCount }, (_, index) => relativeBody(centerProjection, index * 360 / frameCount, 0)),
    angularError: [] as number[],
    fixedViewError: [] as number[],
    residualJump120: [] as number[],
    residualJump60: [] as number[],
    endpointError: [] as number[],
    fixedEndpointError: [] as number[],
    angularSilhouette: [] as number[],
    fixedViewSilhouette: [] as number[],
  };
}

function calibrate(frameCounts: readonly number[], trajectoryStride = 1) {
  const candidates = frameCounts.map(candidate);
  const continuousFixedError: number[] = [];
  let directedEdges = 0;
  let trajectories = 0;
  let poses = 0;
  let maxSpinDegrees = 0;
  let maxAnchorScale = 0;
  let silhouetteSamples = 0;
  for (const source of SLOT_LAYOUT) {
    const from = getSlotWorldPosition(source.id);
    for (const target of getAdjacentSlotIds(source.id)) {
      directedEdges++;
      const to = getSlotWorldPosition(target);
      // Conservative angular envelope: outgoing offset relative to first
      // outgoing wedge, and incoming offset relative to the first donor
      // direction used by getStepRotations. All geometric combinations, not
      // a claim that every combination has a reachable board-state witness.
      const offsets = Array.from({ length: sectorCount }, (_, index) => index * SECTOR_DEGREES);
      const starts = offsets.map(offset => normalizeAngle(getDirectionDegrees(from, to) - SECTOR_DEGREES / 2 + offset)).sort((left, right) => left - right);
      const ends = [...new Set(getAdjacentSlotIds(target).flatMap(donor => offsets.map(offset =>
        normalizeAngle(getDirectionDegrees(to, getSlotWorldPosition(donor)) - SECTOR_DEGREES / 2 + offset))))].sort((left, right) => left - right);
      const anglePairs = starts.flatMap(start => ends.map(end => ({ start, end: flightSpinTo(start, end) })));
      for (const [trajectoryIndex, { start, end }] of anglePairs.entries()) {
        if (trajectoryIndex % trajectoryStride !== 0) { continue; }
        trajectories++;
        maxSpinDegrees = Math.max(maxSpinDegrees, Math.abs(end - start));
        const previous = new Map<number, Point[]>();
        const previous60 = new Map<number, Point[]>();
        for (const [sampleIndex, progress] of timeSamples.entries()) {
          poses++;
          const eased = flightEase(progress);
          const projection = createObjectProjection(interpolateWorldPosition(from, to, eased));
          const rotation = start + (end - start) * eased;
          const lift = flightLift(progress);
          const exact = relativeBody(projection, rotation, lift);
          maxAnchorScale = Math.max(maxAnchorScale, exact.scale);
          const continuousCenter = relativeBody(centerProjection, rotation, 0);
          continuousFixedError.push(maxDifference(exact.points, scaledPoints(continuousCenter.points, exact.scale / continuousCenter.scale)));
          // Deterministic silhouette subset; body error and jump metrics use
          // every pose. Sample every 12th trajectory and ninth time sample.
          const referenceHull = trajectoryIndex % 12 === 0 && sampleIndex % 9 === 0 ? convexHull(exact.points) : null;
          if (referenceHull !== null) { silhouetteSamples++; }
          for (const item of candidates) {
            const frameIndex = nearestFlightFrameIndex(rotation, item.frameCount);
            const quantizedRotation = frameIndex * 360 / item.frameCount;
            // A: exact current perspective, quantized angle, exact anchor.
            const quantized = relativeBody(projection, quantizedRotation, lift).points;
            const residual = residuals(exact.points, quantized);
            const angularError = maxLength(residual);
            // B: registered center-camera atlas, same angle and continuous
            // anchor, scaled by the local/reference perspective scale ratio.
            const fixed = item.frames[frameIndex];
            const fixedPoints = scaledPoints(fixed.points, exact.scale / fixed.scale);
            const fixedError = maxDifference(exact.points, fixedPoints);
            item.angularError.push(angularError);
            item.fixedViewError.push(fixedError);
            if (sampleIndex === 0 || sampleIndex === timeSamples.length - 1) {
              item.endpointError.push(angularError);
              item.fixedEndpointError.push(fixedError);
            }
            const prior = previous.get(item.frameCount);
            if (prior !== undefined) { item.residualJump120.push(maxDifference(residual, prior)); }
            previous.set(item.frameCount, residual);
            // Every other 120Hz sample, plus the exact endpoint, gives the
            // corresponding ideal 60Hz cadence. Residual jump excludes true motion.
            if (sampleIndex % 2 === 0 || sampleIndex === timeSamples.length - 1) {
              const prior60 = previous60.get(item.frameCount);
              if (prior60 !== undefined) { item.residualJump60.push(maxDifference(residual, prior60)); }
              previous60.set(item.frameCount, residual);
            }
            if (referenceHull !== null) {
              item.angularSilhouette.push(silhouetteIoU(referenceHull, quantized));
              item.fixedViewSilhouette.push(silhouetteIoU(referenceHull, fixedPoints));
            }
          }
        }
      }
    }
  }
  let bodyHalfExtent = 0;
  let minCenterScale = Infinity;
  for (let rotation = 0; rotation < 360; rotation++) {
    const frame = relativeBody(centerProjection, rotation, 0);
    minCenterScale = Math.min(minCenterScale, frame.scale);
    for (const point of frame.points) { bodyHalfExtent = Math.max(bodyHalfExtent, Math.abs(point.x), Math.abs(point.y)); }
  }
  const rows = candidates.map(item => ({
    frames: item.frameCount,
    angular: distribution(item.angularError),
    fixedView: distribution(item.fixedViewError),
    jump120: distribution(item.residualJump120),
    jump60: distribution(item.residualJump60),
    endpoint: distribution(item.endpointError),
    fixedEndpoint: distribution(item.fixedEndpointError),
    silhouette: distribution(item.angularSilhouette),
    fixedSilhouette: distribution(item.fixedViewSilhouette),
  }));
  const continuousFixedView = distribution(continuousFixedError);
  const displays = [
    { boardCssWidth: 320, resolution: 2 },
    { boardCssWidth: 390, resolution: 2 },
    { boardCssWidth: BOARD_VIEWBOX.width, resolution: 1 },
    { boardCssWidth: 850, resolution: 2 },
  ].map(display => {
    const scale = display.boardCssWidth * display.resolution / BOARD_VIEWBOX.width;
    // Sampled body-only estimate; reserve two texels each side for padding.
    // Decorations, AA, mipmaps, device limits and atlas packing are separate.
    const minimumBodyTile = Math.ceil(2 * bodyHalfExtent * maxAnchorScale / minCenterScale * scale + 4);
    const positional = rows.find(row => row.angular.max * scale <= 1);
    const smooth = rows.find(row => row.angular.max * scale <= 1 && row.jump120.max * scale <= 1 && row.jump60.max * scale <= 1);
    const roundedTile = Math.ceil(minimumBodyTile / 32) * 32;
    return {
      ...display, minimumBodyTile, roundedTile,
      continuousFixedViewMaxPx: continuousFixedView.max * scale,
      firstCandidateWithin1Px: positional?.frames ?? null,
      firstCandidateWithin1PxAnd1PxJump: smooth?.frames ?? null,
      rgba8MiB: positional === undefined ? null : positional.frames * CAKE_TYPES.length * roundedTile ** 2 * 4 / 1048576,
      smoothRgba8MiB: smooth === undefined ? null : smooth.frames * CAKE_TYPES.length * roundedTile ** 2 * 4 / 1048576,
    };
  });
  return { directedEdges, trajectories, poses, samplesPerFlight: timeSamples.length, silhouetteSamples, maxSpinDegrees,
    peakDegreesPerSecond: maxSpinDegrees * 1.5 / (STEP_TIMING.transferMs / 1000),
    maxAnchorScale, bodyHalfExtent, minCenterScale, continuousFixedView, displays, rows };
}

describe("flight atlas calibration", () => {
  it("preserves the original spin/ease/lift policies and cyclic nearest-frame behavior", () => {
    expect(flightSpinTo(0, 0)).toBe(-360);
    expect(flightSpinTo(0, 30)).toBe(390);
    expect(flightSpinTo(0, 330)).toBe(-390);
    expect(flightSpinTo(240, 60)).toBe(60);
    expect([0, .5, 1].map(flightEase)).toEqual([0, .5, 1]);
    expect(flightLift(.5)).toBe(12);
    expect(flightLift(1)).toBeCloseTo(0);
    expect(nearestFlightFrameIndex(-1, 120)).toBe(0);
    expect(nearestFlightFrameIndex(359, 120)).toBe(0);
    expect(nearestFlightFrameIndex(90, 120)).toBe(30);
  });
  it("computes convex silhouette overlap for identical, disjoint and partially overlapping bodies", () => {
    const square = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
    const hull = convexHull(square);
    expect(silhouetteIoU(hull, square)).toBeCloseTo(1);
    expect(silhouetteIoU(hull, square.map(point => ({ x: point.x + 3, y: point.y })))).toBeCloseTo(0);
    expect(silhouetteIoU(hull, square.map(point => ({ x: point.x + 1, y: point.y })))).toBeCloseTo(1 / 3);
  });
  it("regresses the angular and camera-error separation on every edge", () => {
    const result = calibrate([4, 120, 240, 360], 12);
    expect(result.directedEdges).toBe(62);
    expect(result.trajectories).toBe(372);
    expect(result.poses).toBe(16740);
    expect(result.rows[0].angular.max).toBeGreaterThan(10);
    expect(result.rows[1].angular.max * 780 / BOARD_VIEWBOX.width).toBeLessThan(1);
    expect(result.rows[2].jump120.max * 780 / BOARD_VIEWBOX.width).toBeLessThan(1);
    expect(result.rows[1].endpoint.max).toBeLessThan(1e-6);
    expect(result.continuousFixedView.max * 780 / BOARD_VIEWBOX.width).toBeGreaterThan(3);
  }, 30_000);
  it.runIf(import.meta.env.MODE === "atlas-calibration")("calibrates every directed edge and the conservative angular envelope", () => {
    const result = calibrate(candidateCounts);
    // Machine-readable output from the actual application camera/flight code.
    console.info("FLIGHT_ATLAS_CALIBRATION", JSON.stringify(result));
    expect(result.directedEdges).toBe(62);
    expect(result.trajectories).toBe(4464);
    expect(result.poses).toBe(200880);
    expect(result.silhouetteSamples).toBe(1860);
    expect(result.maxSpinDegrees).toBe(390);
    const baseline = result.rows.find(row => row.frames === 4);
    assert(baseline !== undefined);
    const phone = result.rows.find(row => row.frames === 120);
    assert(phone !== undefined);
    const desktop = result.rows.find(row => row.frames === 360);
    assert(desktop !== undefined);
    expect(baseline.angular.max).toBeGreaterThan(15);
    expect(phone.angular.max * 780 / BOARD_VIEWBOX.width).toBeLessThan(1);
    expect(desktop.angular.max * 1700 / BOARD_VIEWBOX.width).toBeLessThan(1);
    expect(phone.endpoint.max).toBeLessThan(1e-6);
    expect(phone.silhouette.min).toBeGreaterThan(.97);
    // Even a continuous center-view atlas cannot meet the one-pixel goal.
    expect(result.continuousFixedView.max * 780 / BOARD_VIEWBOX.width).toBeGreaterThan(3);
  }, 180_000);
});
