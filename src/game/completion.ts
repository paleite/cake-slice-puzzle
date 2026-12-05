import { GAME_CONFIG } from "./config";
import type { Plate } from "./types";

export function isCompletePlate(plate: Plate): boolean {
  if (plate.slices.length !== GAME_CONFIG.plateCapacity) { return false; }
  // Indexed access can be missing at runtime even when TypeScript assumes a dense array.
  const firstSlice = plate.slices[0] as (typeof plate.slices)[number] | undefined;
  const cakeTypeId = firstSlice?.cakeTypeId;
  return cakeTypeId !== undefined && plate.slices.every((slice) => slice.cakeTypeId === cakeTypeId);
}
