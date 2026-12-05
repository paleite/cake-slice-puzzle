import type { CakeTypeId, Slice } from "../game/types";
import { SECTOR_COUNT, SECTOR_DEGREES } from "./cake-geometry";
import { sortSlicesByType } from "./plate-geometry";

export type SectorMotion = Readonly<{
  from: readonly number[];
  to: readonly number[];
}>;

export function getOutgoingSectorIndexes(slices: readonly Slice[], cakeTypeId: CakeTypeId, count: number): number[] {
  // Remove the trailing edge of the matching group. A group at the end of
  // the cake then needs no rearrangement at all.
  if (count <= 0) { return []; }
  return sortSlicesByType(slices)
    .flatMap((slice, index) => slice.cakeTypeId === cakeTypeId ? [index] : [])
    .slice(-count);
}

export function getDepartureMotion(sliceCount: number, departing: ReadonlySet<number>): SectorMotion {
  let removed = 0;
  const to = Array.from({ length: SECTOR_COUNT }, (_, index) => {
    if (index >= sliceCount) { return 0; }
    if (departing.has(index)) {
      removed++;
      return 0;
    }
    return -removed * SECTOR_DEGREES;
  });
  return { from: Array<number>(SECTOR_COUNT).fill(0), to };
}

export function getArrivalMotion(sliceCount: number, incoming: ReadonlySet<number>): SectorMotion {
  // The displayed array is already the post-transfer sorted cake, with
  // incoming sectors hidden. Begin at the survivors' original positions.
  let inserted = 0;
  const from = Array.from({ length: SECTOR_COUNT }, (_, index) => {
    if (index >= sliceCount) { return 0; }
    if (incoming.has(index)) {
      inserted++;
      return 0;
    }
    return -inserted * SECTOR_DEGREES;
  });
  return { from, to: Array<number>(SECTOR_COUNT).fill(0) };
}

export function interpolateSectorOffsets(motion: SectorMotion, progress: number): number[] {
  const clamped = Math.max(0, Math.min(1, progress));
  return motion.from.map((angle, index) => angle + (motion.to[index] - angle) * clamped);
}

export function hasSectorMotion(motion: SectorMotion): boolean {
  return motion.from.some((angle, index) => angle !== motion.to[index]);
}
