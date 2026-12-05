import type { CakeTypeId } from "../game/types";

export const FLIGHT_ATLAS_CELL = 48;
export const FLIGHT_ATLAS_WIDTH = 192;
export const FLIGHT_ATLAS_HEIGHT = 96;
export const FLIGHT_ATLAS_FRAMES = 4;

/** The concept sheet has four approximate views, not exact camera renders.
 * Map the source angle labels to the nearest frame cyclically. */
export function flightSpriteFrame(flavor: CakeTypeId, rotationDegrees: number): { row: number; column: number } | null {
  const row = flavor === "strawberry" ? 0 : flavor === "chocolate" ? 1 : null;
  if (row === null || !Number.isFinite(rotationDegrees)) { return null; }
  const angle = ((rotationDegrees % 360) + 360) % 360;
  return { row, column: Math.round(angle / 90) % FLIGHT_ATLAS_FRAMES };
}
