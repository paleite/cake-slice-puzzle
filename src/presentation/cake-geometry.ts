import type { CakeTypeId, Slice } from "../game/types";
import { normalizeAngle } from "./plate-geometry";
import type { ObjectProjection, WorldPosition } from "./camera";

export const SECTOR_COUNT = 6;
export const SECTOR_DEGREES = 60;
export const CAKE_RADIUS = 38;
export const CAKE_HEIGHT = 18;
export const CREAM_BOTTOM = 6.4;
export const CREAM_TOP = 11.6;
export const FROSTING_BOTTOM = 14.8;
const FIRST_BOUNDARY = -120;

export type CakeSector = CakeTypeId | null;
export type CakeSegment = Readonly<{
  flavor: CakeTypeId;
  startIndex: number;
  count: number;
}>;
export type AngularInterval = Readonly<{ start: number; end: number }>;
export type CutFace = Readonly<{ angle: number; flavor: CakeTypeId }>;
export type PositionedSector = Readonly<{ index: number; flavor: CakeTypeId; start: number; end: number }>;

export function positionedSectors(sectors: readonly CakeSector[], rotation: number, offsets?: readonly number[]): PositionedSector[] {
  return sectors.flatMap((flavor, index) => {
    if (flavor == null) return [];
    const start = sectorBoundary(index, rotation) + (offsets?.[index] ?? 0);
    return [{ index, flavor, start, end: start + SECTOR_DEGREES }];
  });
}

export function sectorsTouch(left: PositionedSector, right: PositionedSector): boolean {
  const gap = normalizeAngle(right.start - left.end);
  return gap < 1e-7 || 360 - gap < 1e-7;
}

/** Group physically adjacent wedges, including those which close a gap during reflow. */
export function positionedSegments(wedges: readonly PositionedSector[]): (CakeSegment & AngularInterval)[] {
  if (wedges.length === 0) return [];
  const joinsPrevious = (index: number) => {
    const current = wedges[index];
    const previous = wedges[(index + wedges.length - 1) % wedges.length];
    return current.flavor === previous.flavor && sectorsTouch(previous, current);
  };
  if (wedges.every((_, index) => joinsPrevious(index))) {
    const first = wedges[0];
    return [{ flavor: first.flavor, startIndex: first.index, count: wedges.length, start: first.start, end: first.start + wedges.length * SECTOR_DEGREES }];
  }
  return wedges.flatMap((wedge, index) => {
    if (joinsPrevious(index)) return [];
    let count = 1;
    while (count < wedges.length && joinsPrevious((index + count) % wedges.length)) count++;
    return [{ flavor: wedge.flavor, startIndex: wedge.index, count, start: wedge.start, end: wedge.start + count * SECTOR_DEGREES }];
  });
}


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

/** A cylinder's visible arc ends at the two tangent rays from the camera. */
export function visibleOuterArcs({ start, end }: AngularInterval, cameraDirection: WorldPosition, radius = CAKE_RADIUS): AngularInterval[] {
  const distance = Math.hypot(cameraDirection.x, cameraDirection.y);
  if (distance <= radius) throw new RangeError("Camera must be outside the cake cylinder");
  const facing = Math.atan2(cameraDirection.y, cameraDirection.x) * 180 / Math.PI;
  const half = Math.acos(radius / distance) * 180 / Math.PI;
  const result: AngularInterval[] = [];
  for (let turn = Math.floor((start - facing - half) / 360); turn <= Math.ceil((end - facing + half) / 360); turn += 1) {
    const arcStart = Math.max(start, facing - half + turn * 360);
    const arcEnd = Math.min(end, facing + half + turn * 360);
    if (arcEnd - arcStart > 1e-7) result.push({ start: arcStart, end: arcEnd });
  }
  return result;
}

/** Radial walls face the camera only at cake-to-empty transitions. */
export function visibleCutFaces(sectors: readonly CakeSector[], rotation: number, cameraDirection: WorldPosition, offsets?: readonly number[]): CutFace[] {
  const faces: CutFace[] = [];
  const wedges = positionedSectors(sectors, rotation, offsets);
  const outward = (angle: number) => {
    const radians = angle * Math.PI / 180;
    return Math.sin(radians) * cameraDirection.x - Math.cos(radians) * cameraDirection.y;
  };
  for (const [index, wedge] of wedges.entries()) {
    const previous = wedges[(index + wedges.length - 1) % wedges.length];
    const next = wedges[(index + 1) % wedges.length];
    if (!sectorsTouch(previous, wedge) && outward(wedge.start) > 1e-7) faces.push({ angle: wedge.start, flavor: wedge.flavor });
    if (!sectorsTouch(wedge, next) && outward(wedge.end) < -1e-7) faces.push({ angle: wedge.end, flavor: wedge.flavor });
  }
  const towardsCamera = (angle: number) => Math.cos(angle * Math.PI / 180) * cameraDirection.x + Math.sin(angle * Math.PI / 180) * cameraDirection.y;
  return faces.sort((left, right) => towardsCamera(left.angle) - towardsCamera(right.angle));
}

/** Small deterministic deviations in material boundaries, not the gameplay silhouette. */
export function materialHeight(angle: number, rotation: number, nominal: number): number {
  const radians = normalizeAngle(angle - rotation) * Math.PI / 180;
  return nominal + 0.32 * Math.sin(radians * 5) + 0.18 * Math.cos(radians * 9);
}

function coordinates(point: { x: number; y: number }): string {
  return `${point.x.toFixed(4)} ${point.y.toFixed(4)}`;
}

/** Sample circular world arcs at a maximum 4° step before projecting them.
 * The sampled vertices use the exact pinhole projection; SVG joins them with chords.
 */
function sampleAngles(start: number, end: number): number[] {
  const count = Math.max(1, Math.ceil((end - start) / 4));
  return Array.from({ length: count + 1 }, (_, index) => start + (end - start) * index / count);
}

/** All geometry is generated in one object's local screen coordinates, translated
 * from the shared world camera. Lift is a real world Z offset, never a 2D transform.
 */
export function createCakeGeometry(projection: ObjectProjection, lift = 0) {
  function projectCakePoint(angle: number, radius = CAKE_RADIUS, height = 0) {
    const radians = normalizeAngle(angle) * Math.PI / 180;
    return projection.project(radius * Math.cos(radians), radius * Math.sin(radians), height + lift);
  }

  function arcPoints(start: number, end: number, radius: number, height: number): string[] {
    return sampleAngles(start, end).map((angle) => coordinates(projectCakePoint(angle, radius, height)));
  }

  function arcPath(start: number, end: number, radius = CAKE_RADIUS, height = CAKE_HEIGHT): string {
    return `M${arcPoints(start, end, radius, height).join(" L")}`;
  }

  function sectorPath({ start, end }: AngularInterval, height = CAKE_HEIGHT, radius = CAKE_RADIUS): string {
    if (end - start >= 360 - 1e-7) return `${arcPath(0, 360, radius, height)} Z`;
    return `M${coordinates(projectCakePoint(start, 0, height))} L${arcPoints(start, end, radius, height).join(" L")} Z`;
  }

  function wallPath({ start, end }: AngularInterval, lower: number, upper: number, radius = CAKE_RADIUS): string {
    return `M${arcPoints(start, end, radius, upper).join(" L")} L${arcPoints(start, end, radius, lower).reverse().join(" L")} Z`;
  }

  function creamWallPath({ start, end }: AngularInterval, rotation: number): string {
    const angles = sampleAngles(start, end);
    const edge = (angle: number, nominal: number) =>
      coordinates(projectCakePoint(angle, CAKE_RADIUS, materialHeight(angle, rotation, nominal)));
    return `M${angles.map((angle) => edge(angle, CREAM_TOP)).join(" L")} L${angles.slice().reverse().map((angle) => edge(angle, CREAM_BOTTOM)).join(" L")} Z`;
  }

  function cutPath(angle: number, lower: number, upper: number, rotation?: number): string {
    const heightAtEdge = (height: number) => rotation === undefined ? height : materialHeight(angle, rotation, height);
    return `M${coordinates(projectCakePoint(angle, 0, upper))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS, heightAtEdge(upper)))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS, heightAtEdge(lower)))} L${coordinates(projectCakePoint(angle, 0, lower))} Z`;
  }

  function seamPath(index: number, rotation: number, height = CAKE_HEIGHT): string {
    const angle = sectorBoundary(index, rotation);
    return `M${coordinates(projectCakePoint(angle, 0, height))} L${coordinates(projectCakePoint(angle, CAKE_RADIUS - 0.5, height))}`;
  }

  return { projectCakePoint, arcPath, sectorPath, wallPath, creamWallPath, cutPath, seamPath };
}
