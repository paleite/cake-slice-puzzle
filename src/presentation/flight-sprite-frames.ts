import type { CakeTypeId } from "../game/types";
import { CAKE_HEIGHT, CAKE_RADIUS, SECTOR_DEGREES, sectorBoundary } from "./cake-geometry";
import type { ObjectProjection } from "./camera";
import { normalizeAngle } from "./plate-geometry";

export const FLIGHT_ATLAS_CELL = 48;
export const FLIGHT_ATLAS_WIDTH = 192;
export const FLIGHT_ATLAS_HEIGHT = 96;
export const FLIGHT_ATLAS_FRAMES = 4;

/** Nearest cyclic frame, including the seam from the last frame to zero. */
export function nearestFlightFrameIndex(rotationDegrees: number, frameCount: number): number {
  return Math.round(normalizeAngle(rotationDegrees) / (360 / frameCount)) % frameCount;
}

/** Continuous wedge-center placement used by the experimental renderer. */
export function flightSpriteAnchor(projection: ObjectProjection, rotation: number, lift: number) {
  const midpoint = (sectorBoundary(0, rotation) + SECTOR_DEGREES / 2) * Math.PI / 180;
  return projection.project(Math.cos(midpoint) * CAKE_RADIUS * .55, Math.sin(midpoint) * CAKE_RADIUS * .55, CAKE_HEIGHT / 2 + lift);
}

/** The concept sheet has four approximate views, not exact camera renders.
 * Map the source angle labels to the nearest frame cyclically. */
export function flightSpriteFrame(flavor: CakeTypeId, rotationDegrees: number): { row: number; column: number } | null {
  const row = flavor === "strawberry" ? 0 : flavor === "chocolate" ? 1 : null;
  if (row === null || !Number.isFinite(rotationDegrees)) { return null; }
  return { row, column: nearestFlightFrameIndex(rotationDegrees, FLIGHT_ATLAS_FRAMES) };
}
