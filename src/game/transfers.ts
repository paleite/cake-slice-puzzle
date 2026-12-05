import { GAME_CONFIG } from "./config";
import { getAdjacentSlotIds } from "./geometry";
import { decodeCandidate, encodeBoard, enumeratePackedCandidates } from "./resolution-board";
import type { CakeTypeId, GameState, SlotId, TransferEvent } from "./types";

export type MergeCandidate = {
  cakeTypeId: CakeTypeId;
  targetSlotId: SlotId;
  transfers: TransferEvent[];
  completesCake: boolean;
  targetExistingCount: number;
  targetFreeCapacity: number;
};

function getPlate(state: GameState, slotId: SlotId) {
  return state.slots.find((slot) => slot.id === slotId)?.plate ?? null;
}

function countType(state: GameState, slotId: SlotId, cakeTypeId: CakeTypeId): number {
  return getPlate(state, slotId)?.slices.filter((slice) => slice.cakeTypeId === cakeTypeId).length ?? 0;
}

function getFreeCapacity(state: GameState, slotId: SlotId): number {
  const plate = getPlate(state, slotId);
  return plate === null ? 0 : GAME_CONFIG.plateCapacity - plate.slices.length;
}

/** Maximum legal quantity for a single orthogonal hop in the current state.
 * Component membership is a search constraint, never a transfer permission.
 */
export function getTransferCapacity(state: GameState, sourceSlotId: SlotId, targetSlotId: SlotId, cakeTypeId: CakeTypeId): number {
  if (!getAdjacentSlotIds(sourceSlotId).includes(targetSlotId)) { return 0; }
  if (countType(state, targetSlotId, cakeTypeId) === 0) { return 0; }
  return Math.max(0, Math.min(countType(state, sourceSlotId, cakeTypeId), getFreeCapacity(state, targetSlotId)));
}

export function getMatchingComponentSlotIds(state: GameState, originSlotId: SlotId, cakeTypeId: CakeTypeId): SlotId[] {
  if (countType(state, originSlotId, cakeTypeId) === 0) { return []; }
  const visited = new Set<SlotId>();
  const pending: SlotId[] = [originSlotId];

  while (pending.length > 0) {
    const current = pending.shift();
    if (current === undefined || visited.has(current)) { continue; }
    visited.add(current);
    for (const adjacent of getAdjacentSlotIds(current)) {
      if (!visited.has(adjacent) && countType(state, adjacent, cakeTypeId) > 0) { pending.push(adjacent); }
    }
  }
  return [...visited];
}

/** Game-state adapter; the planner and public enumeration share the same
 * complete count-based candidate generator. */
export function* enumerateMergeCandidates(state: GameState, originSlotId: SlotId, excludedCakeTypeIds: ReadonlySet<CakeTypeId> = new Set()): Generator<MergeCandidate> {
  const { board, geometry } = encodeBoard(state, originSlotId);
  for (const candidate of enumeratePackedCandidates(board, geometry)) {
    const decoded = decodeCandidate(candidate, geometry);
    if (!excludedCakeTypeIds.has(decoded.cakeTypeId)) { yield decoded; }
  }
}

export function findMergeCandidate(state: GameState, originSlotId: SlotId, excludedCakeTypeIds: ReadonlySet<CakeTypeId>): MergeCandidate | null {
  for (const candidate of enumerateMergeCandidates(state, originSlotId, excludedCakeTypeIds)) { return candidate; }
  return null;
}

export function applyTransfer(state: GameState, transfer: TransferEvent): GameState {
  const capacity = getTransferCapacity(state, transfer.sourceSlotId, transfer.targetSlotId, transfer.cakeTypeId);
  if (!Number.isInteger(transfer.sliceCount) || transfer.sliceCount <= 0 || transfer.sliceCount > capacity) {
    throw new RangeError(`Illegal transfer: ${transfer.sourceSlotId} → ${transfer.targetSlotId}, ${transfer.sliceCount} ${transfer.cakeTypeId} slices (capacity ${capacity})`);
  }
  const slots = state.slots.map((slot) => {
    if (slot.id !== transfer.sourceSlotId && slot.id !== transfer.targetSlotId) { return slot; }
    if (slot.plate === null) { return slot; }
    if (slot.id === transfer.sourceSlotId) {
      let remaining = transfer.sliceCount;
      const slices = slot.plate.slices.filter((slice) => {
        if (slice.cakeTypeId === transfer.cakeTypeId && remaining > 0) { remaining -= 1; return false; }
        return true;
      });
      return { ...slot, plate: slices.length === 0 ? null : { ...slot.plate, slices } };
    }
    return { ...slot, plate: { ...slot.plate, slices: [...slot.plate.slices, ...Array.from({ length: transfer.sliceCount }, () => ({ cakeTypeId: transfer.cakeTypeId }))] } };
  });
  return { ...state, slots };
}

export function applyMergeCandidate(state: GameState, candidate: MergeCandidate): GameState {
  return candidate.transfers.reduce((current, transfer) => applyTransfer(current, transfer), state);
}
