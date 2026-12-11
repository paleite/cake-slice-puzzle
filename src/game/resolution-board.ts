import { GAME_CONFIG } from "./config";
import { getAdjacentSlotIds } from "./geometry";
import type { MergeCandidate } from "./transfers";
import { CAKE_TYPES, type GameState, type SlotId } from "./types";

// Three bits per flavor suffice for counts 0–6. Only legal plate compositions
// are cached (at most C(14, 6) = 3,003 with eight flavors, including empty).
// Keep the packed fields within 32 bits; a new flavor must not alias an existing one.
if (3 * CAKE_TYPES.length > 32) { throw new RangeError("Too many flavors for packed plate counts"); }
const capacity = GAME_CONFIG.plateCapacity;
const units = CAKE_TYPES.map((_, index) => 1 << (3 * index));
const flavorOrder = CAKE_TYPES.map((_, index) => index)
  .sort((left, right) => CAKE_TYPES[left].localeCompare(CAKE_TYPES[right]));
type PlateInfo = Readonly<{ counts: readonly number[]; total: number; squares: number; pure: boolean }>;
const metadata = new Map<number, PlateInfo>();

export function plateInfo(encoded: number): PlateInfo {
  const cached = metadata.get(encoded);
  if (cached !== undefined) { return cached; }
  const counts = units.map((_, index) => (encoded >>> (3 * index)) & 7);
  let total = 0;
  let squares = 0;
  let flavors = 0;
  for (const count of counts) {
    total += count;
    squares += count * count;
    if (count > 0) { flavors++; }
  }
  const info = { counts, total, squares, pure: flavors === 1 };
  metadata.set(encoded, info);
  return info;
}

export type PackedBoard = readonly number[];
export type BoardGeometry = Readonly<{
  slotIds: readonly SlotId[];
  adjacency: readonly (readonly number[])[];
  origin: number;
  slotCount: number;
}>;

// Empty slots never receive slices during resolution; omit them from the
// representation while retaining their contribution to the empty-slot rank.
export function encodeBoard(state: GameState, originSlotId: SlotId): { board: PackedBoard; geometry: BoardGeometry } {
  const occupied = state.slots.filter((slot) => slot.plate !== null);
  const slotIds = occupied.map((slot) => slot.id);
  const indexes = new Map(slotIds.map((id, index) => [id, index]));
  const adjacency = slotIds.map((id) => getAdjacentSlotIds(id)
    .flatMap((neighbor) => {
      const index = indexes.get(neighbor);
      return index === undefined ? [] : [index];
    }).sort((left, right) => left - right));
  const board = occupied.map((slot) => (slot.plate?.slices ?? [])
    .reduce((encoded, slice) => encoded + units[CAKE_TYPES.indexOf(slice.cakeTypeId)], 0));
  return { board, geometry: { slotIds, adjacency, origin: indexes.get(originSlotId) ?? -1, slotCount: state.slots.length } };
}

export function packedKey(board: PackedBoard): string {
  return board.join(",");
}

// The board has 20 slots, so a 32-bit mask can describe every component.
export function matchingMasks(board: PackedBoard, geometry: BoardGeometry): readonly number[] {
  const masks = Array<number>(CAKE_TYPES.length).fill(0);
  if (geometry.origin < 0 || board[geometry.origin] === 0) { return masks; }
  const originCounts = plateInfo(board[geometry.origin]).counts;
  for (let flavor = 0; flavor < CAKE_TYPES.length; flavor++) {
    if (originCounts[flavor] === 0) { continue; }
    let mask = 1 << geometry.origin;
    const pending = [geometry.origin];
    for (let index = 0; index < pending.length; index++) {
      for (const neighbor of geometry.adjacency[pending[index]]) {
        const bit = 1 << neighbor;
        if ((mask & bit) === 0 && plateInfo(board[neighbor]).counts[flavor] > 0) {
          mask |= bit;
          pending.push(neighbor);
        }
      }
    }
    masks[flavor] = mask;
  }
  return masks;
}

type Donor = readonly [source: number, quantity: number];
type Target = Readonly<{
  flavor: number;
  target: number;
  existing: number;
  free: number;
  pure: boolean;
  maximum: number;
  donors: readonly Donor[];
}>;
export type PackedCandidate = Readonly<{
  flavor: number;
  target: number;
  existing: number;
  free: number;
  pure: boolean;
  total: number;
  completesCake: boolean;
  transfers: readonly Donor[];
}>;

/** Every positive donor allocation, including partial ones. Enumeration
 * order is deterministic and is not a restriction on transfer legality. */
export function* enumeratePackedCandidates(board: PackedBoard, geometry: BoardGeometry, masks = matchingMasks(board, geometry)): Generator<PackedCandidate> {
  const targets: Target[] = [];
  for (const flavor of flavorOrder) {
    const mask = masks[flavor];
    if (mask === 0) { continue; }
    for (let target = 0; target < board.length; target++) {
      if ((mask & (1 << target)) === 0) { continue; }
      const info = plateInfo(board[target]);
      const free = capacity - info.total;
      if (free <= 0) { continue; }
      const donors: Donor[] = [];
      let available = 0;
      for (const source of geometry.adjacency[target]) {
        if ((mask & (1 << source)) === 0) { continue; }
        const quantity = plateInfo(board[source]).counts[flavor];
        if (quantity > 0) {
          donors.push([source, quantity]);
          available += quantity;
        }
      }
      if (available === 0) { continue; }
      targets.push({ flavor, target, existing: info.counts[flavor], free, pure: info.pure,
        maximum: Math.min(free, available), donors });
    }
  }
  targets.sort((left, right) =>
    Number(right.pure && right.maximum === right.free) - Number(left.pure && left.maximum === left.free)
    || right.existing - left.existing || right.free - left.free || left.target - right.target
    || CAKE_TYPES[left.flavor].localeCompare(CAKE_TYPES[right.flavor]));
  for (const target of targets) {
    const { donors, maximum } = target;
    const suffix = Array<number>(donors.length + 1).fill(0);
    for (let index = donors.length - 1; index >= 0; index--) { suffix[index] = suffix[index + 1] + donors[index][1]; }
    function* allocate(index: number, remaining: number, transfers: readonly Donor[]): Generator<readonly Donor[]> {
      if (remaining === 0) {
        yield transfers;
        return;
      }
      const donor = donors[index] as Donor | undefined;
      if (donor === undefined) { return; }
      const [source, available] = donor;
      for (let quantity = Math.min(available, remaining); quantity >= Math.max(0, remaining - suffix[index + 1]); quantity--) {
        yield* allocate(index + 1, remaining - quantity, quantity === 0 ? transfers : [...transfers, [source, quantity]]);
      }
    }
    for (let total = maximum; total > 0; total--) {
      for (const transfers of allocate(0, total, [])) {
        yield { flavor: target.flavor, target: target.target, existing: target.existing, free: target.free,
          pure: target.pure, total, completesCake: target.pure && total === target.free, transfers };
      }
    }
  }
}

export function applyPackedCandidate(board: PackedBoard, candidate: PackedCandidate): PackedBoard {
  const next = board.slice();
  const unit = units[candidate.flavor];
  for (const [source, quantity] of candidate.transfers) { next[source] -= quantity * unit; }
  next[candidate.target] = candidate.completesCake ? 0 : next[candidate.target] + candidate.total * unit;
  return next;
}

export function decodeCandidate(candidate: PackedCandidate, geometry: BoardGeometry): MergeCandidate {
  const targetSlotId = geometry.slotIds[candidate.target];
  const cakeTypeId = CAKE_TYPES[candidate.flavor];
  return { cakeTypeId, targetSlotId, completesCake: candidate.completesCake,
    targetExistingCount: candidate.existing, targetFreeCapacity: candidate.free,
    transfers: candidate.transfers.map(([source, sliceCount]) => ({
      type: "transfer", sourceSlotId: geometry.slotIds[source], targetSlotId, cakeTypeId, sliceCount,
    })) };
}
