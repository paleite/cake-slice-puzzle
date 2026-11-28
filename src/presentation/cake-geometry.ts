import type { CakeTypeId, Slice } from "../game/types";
import { normalizeAngle } from "./plate-geometry";

export const SECTOR_COUNT = 6;
export const SECTOR_DEGREES = 60;
export const CAKE_RADIUS = 38;
export const CAKE_HEIGHT = 14;
export const CAKE_CENTER = { x: 50, y: 54 } as const;
export const CAKE_Y_SCALE = 0.62;
const FIRST_BOUNDARY = -120;

export type CakeSector = CakeTypeId | null;
export type CakeSegment = Readonly<{
  flavor: CakeTypeId;
  startIndex: number;
  count: number;
}>;
export type AngularInterval = Readonly<{ start: number; end: number }>;
export type CutFace = Readonly<{ angle: number; flavor: CakeTypeId }>;

export function visibleSectors(sortedSlices: readonly Slice[], hidden?: ReadonlySet<number>): CakeSector[] {
  return Array.from({ length: SECTOR_COUNT }, (_, index) =>
    hidden?.has(index) ? null : sortedSlices[index]?.cakeTypeId ?? null);
}

/** Group cyclic contiguous flavors; hidden wedges remain holes, never compacted. */
export function groupCakeSegments(sectors: readonly CakeSector[]): CakeSegment[] {
  const segments: CakeSegment[] = [];
  const allMatching = sectors[0] !== null && sectors[0] !== undefined
    && sectors.every((flavor) => flavor === sectors[0]);
  if (allMatching) return [{ flavor: sectors[0]!, startIndex: 0, count: SECTOR_COUNT }];
  for (let index = 0; index < SECTOR_COUNT; index += 1) {
    const flavor = sectors[index];
    if (flavor == null || sectors[(index + SECTOR_COUNT - 1) % SECTOR_COUNT] === flavor) continue;
    let count = 1;
    while (count < SECTOR_COUNT && sectors[(index + count) % SECTOR_COUNT] === flavor) count += 1;
    segments.push({ flavor, startIndex: index, count });
  }
  return segments;
}

export function sectorBoundary(index: number, rotation: number): number {
  return FIRST_BOUNDARY + index * SECTOR_DEGREES + normalizeAngle(rotation);
}

export function segmentInterval(segment: CakeSegment, rotation: number): AngularInterval {
  const start = sectorBoundary(segment.startIndex, rotation);
  return { start, end: start + segment.count * SECTOR_DEGREES };
}

/** The camera faces positive Y. Only the front semicircle is visible. */
export function visibleOuterArcs({ start, end }: AngularInterval): AngularInterval[] {
  const result: AngularInterval[] = [];
  for (let turn = Math.floor(start / 360); turn <= Math.floor(end / 360); turn += 1) {
    const arcStart = Math.max(start, turn * 360);
    const arcEnd = Math.min(end, turn * 360 + 180);
    if (arcEnd - arcStart > 1e-7) result.push({ start: arcStart, end: arcEnd });
  }
  return result;
}

/** Only cake-to-empty transitions expose a cut face, never flavor-to-flavor transitions. */
export function visibleCutFaces(sectors: readonly CakeSector[], rotation: number): CutFace[] {
  const faces: CutFace[] = [];
  for (let index = 0; index < SECTOR_COUNT; index += 1) {
    const before = sectors[(index + SECTOR_COUNT - 1) % SECTOR_COUNT];
    const after = sectors[index];
    const angle = sectorBoundary(index, rotation);
    const cosine = Math.cos(angle * Math.PI / 180);
    if (before == null && after != null && cosine < -1e-7) faces.push({ angle, flavor: after });
    if (before != null && after == null && cosine > 1e-7) faces.push({ angle, flavor: before });
  }
  return faces.sort((left, right) => Math.sin(left.angle * Math.PI / 180) - Math.sin(right.angle * Math.PI / 180));
}

export function projectCakePoint(angle: number, radius = CAKE_RADIUS, height = 0) {
  const radians = normalizeAngle(angle) * Math.PI / 180;
  return {
    x: CAKE_CENTER.x + radius * Math.cos(radians),
    y: CAKE_CENTER.y + radius * Math.sin(radians) * CAKE_Y_SCALE - height,
  };
}

function coordinates(point: { x: number; y: number }): string {
  return `${point.x.toFixed(4)} ${point.y.toFixed(4)}`;
}

export function arcPath(start: number, end: number, radius = CAKE_RADIUS, height = CAKE_HEIGHT): string {
  return `M${coordinates(projectCakePoint(start, radius, height))} A${radius} ${radius * CAKE_Y_SCALE} 0 ${end - start > 180 ? 1 : 0} 1 ${coordinates(projectCakePoint(end, radius, height))}`;
}

export function sectorPath({ start, end }: AngularInterval, height = CAKE_HEIGHT, radius = CAKE_RADIUS): string {
  if (end - start >= 360 - 1e-7) {
    // Two half-arcs are required for an SVG full circle.
    const left = coordinates(projectCakePoint(180, radius, height));
    const right = coordinates(projectCakePoint(0, radius, height));
    return `M${left} A${radius} ${radius * CAKE_Y_SCALE} 0 0 1 ${right} A${radius} ${radius * CAKE_Y_SCALE} 0 0 1 ${left} Z`;
  }
  return `M${coordinates(projectCakePoint(start, 0, height))} L${arcPath(start, end, radius, height).slice(1)} Z`;
}

export function wallPath({ start, end }: AngularInterval, lower: number, upper: number): string {
  return `${arcPath(start, end, CAKE_RADIUS, upper)} L${coordinates(projectCakePoint(end, CAKE_RADIUS, lower))} A${CAKE_RADIUS} ${CAKE_RADIUS * CAKE_Y_SCALE} 0 0 0 ${coordinates(projectCakePoint(start, CAKE_RADIUS, lower))} Z`;
}

/** Small deterministic deviations in material boundaries, not the gameplay silhouette. */
export function materialHeight(angle: number, rotation: number, nominal: number): number {
  const radians = normalizeAngle(angle - rotation) * Math.PI / 180;
  return nominal + 0.32 * Math.sin(radians * 5) + 0.18 * Math.cos(radians * 9);
}

export function creamWallPath({ start, end }: AngularInterval, rotation: number): string {
  const count = Math.max(1, Math.ceil((end - start) / 5));
  const angles = Array.from({ length: count + 1 }, (_, index) => start + (end - start) * index / count);
  const edge = (angle: number, nominal: number) =>
    coordinates(projectCakePoint(angle, CAKE_RADIUS, materialHeight(angle, rotation, nominal)));
  return `M${angles.map((angle) => edge(angle, 9)).join(" L")} L${angles.slice().reverse().map((angle) => edge(angle, 5)).join(" L")} Z`;
}

export function cutPath(angle: number, lower: number, upper: number, rotation?: number): string {
  const heightAtEdge = (height: number) => rotation === undefined ? height : materialHeight(angle, rotation, height);
  return `M${coordinates(projectCakePoint(angle, 0, upper))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS, heightAtEdge(upper)))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS, heightAtEdge(lower)))} L${coordinates(projectCakePoint(angle, 0, lower))} Z`;
}

export function seamPath(index: number, rotation: number, height = CAKE_HEIGHT): string {
  const angle = sectorBoundary(index, rotation);
  return `M${coordinates(projectCakePoint(angle, 0, height))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS - 0.5, height))}`;
}
