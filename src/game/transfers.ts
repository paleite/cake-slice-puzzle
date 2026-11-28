import { GAME_CONFIG } from "./config";
import { getAdjacentSlotIds } from "./geometry";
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

function getCakeTypes(state: GameState, slotId: SlotId): CakeTypeId[] {
  return [...new Set(getPlate(state, slotId)?.slices.map((slice) => slice.cakeTypeId) ?? [])];
}

function getFreeCapacity(state: GameState, slotId: SlotId): number {
  const plate = getPlate(state, slotId);
  return plate === null ? 0 : GAME_CONFIG.plateCapacity - plate.slices.length;
}

/** Maximum legal quantity for a single orthogonal hop in the current state.
 * Component membership is a search constraint, never a transfer permission.
 */
export function getTransferCapacity(state: GameState, sourceSlotId: SlotId, targetSlotId: SlotId, cakeTypeId: CakeTypeId): number {
  if (!getAdjacentSlotIds(sourceSlotId).includes(targetSlotId)) return 0;
  if (countType(state, targetSlotId, cakeTypeId) === 0) return 0;
  return Math.max(0, Math.min(countType(state, sourceSlotId, cakeTypeId), getFreeCapacity(state, targetSlotId)));
}

export function getMatchingComponentSlotIds(state: GameState, originSlotId: SlotId, cakeTypeId: CakeTypeId): SlotId[] {
  if (countType(state, originSlotId, cakeTypeId) === 0) return [];
  const visited = new Set<SlotId>();
  const pending: SlotId[] = [originSlotId];

  while (pending.length > 0) {
    const current = pending.shift();
    if (current === undefined || visited.has(current)) continue;
    visited.add(current);
    for (const adjacent of getAdjacentSlotIds(current)) {
      if (!visited.has(adjacent) && countType(state, adjacent, cakeTypeId) > 0) pending.push(adjacent);
    }
  }
  return [...visited];
}

/** Enumerate every positive legal donor allocation, largest batches first.
 * Each source is a direct neighbor of the target in the matching component
 * at the start of this simultaneous transfer beat. Further hops need a new beat.
 */
function* buildMergeCandidates(
  state: GameState,
  component: readonly SlotId[],
  cakeTypeId: CakeTypeId,
  targetSlotId: SlotId,
  slotOrder: ReadonlyMap<SlotId, number>,
): Generator<MergeCandidate> {
  const targetPlate = getPlate(state, targetSlotId);
  if (targetPlate === null) return;
  const targetExistingCount = countType(state, targetSlotId, cakeTypeId);
  const targetFreeCapacity = getFreeCapacity(state, targetSlotId);
  const sources = component.filter((slotId) => getTransferCapacity(state, slotId, targetSlotId, cakeTypeId) > 0)
    .sort((left, right) => (slotOrder.get(left) ?? 0) - (slotOrder.get(right) ?? 0))
    .map((slotId) => ({ slotId, count: countType(state, slotId, cakeTypeId) }));
  const maximumTotal = Math.min(targetFreeCapacity, sources.reduce((sum, source) => sum + source.count, 0));
  if (maximumTotal === 0) return;
  const suffixCounts = Array<number>(sources.length + 1).fill(0);
  for (let index = sources.length - 1; index >= 0; index--) {
    suffixCounts[index] = suffixCounts[index + 1] + sources[index].count;
  }

  function* allocations(index: number, remaining: number, total: number, transfers: TransferEvent[]): Generator<MergeCandidate> {
    if (remaining === 0) {
      yield {
        cakeTypeId, targetSlotId, transfers,
        completesCake: targetExistingCount + total === GAME_CONFIG.plateCapacity
          && targetPlate !== null && targetPlate.slices.length + total === GAME_CONFIG.plateCapacity,
        targetExistingCount, targetFreeCapacity,
      };
      return;
    }
    const source = sources[index];
    if (source === undefined) return;
    const minimum = Math.max(0, remaining - suffixCounts[index + 1]);
    const maximum = Math.min(source.count, remaining);
    // Earlier sources first retains the existing deterministic donor preference.
    for (let count = maximum; count >= minimum; count--) {
      yield* allocations(index + 1, remaining - count, total, count === 0 ? transfers : [
        ...transfers, { type: "transfer", sourceSlotId: source.slotId, targetSlotId, cakeTypeId, sliceCount: count },
      ]);
    }
  }
  for (let total = maximumTotal; total >= 1; total--) {
    yield* allocations(0, total, total, []);
  }
}

export function* enumerateMergeCandidates(state: GameState, originSlotId: SlotId, excludedCakeTypeIds: ReadonlySet<CakeTypeId> = new Set()): Generator<MergeCandidate> {
  const slotOrder = new Map<SlotId, number>(state.slots.map((slot, index) => [slot.id, index]));
  const targets = getCakeTypes(state, originSlotId)
    .filter((cakeTypeId) => !excludedCakeTypeIds.has(cakeTypeId))
    .flatMap((cakeTypeId) => {
      const component = getMatchingComponentSlotIds(state, originSlotId, cakeTypeId);
      if (component.length < 2) return [];
      return component.filter((slotId) => getFreeCapacity(state, slotId) > 0).map((targetSlotId) => {
        const targetExistingCount = countType(state, targetSlotId, cakeTypeId);
        const targetFreeCapacity = getFreeCapacity(state, targetSlotId);
        const adjacentMatching = component.reduce((sum, slotId) =>
          sum + getTransferCapacity(state, slotId, targetSlotId, cakeTypeId), 0);
        return { cakeTypeId, component, targetSlotId, targetExistingCount, targetFreeCapacity,
          adjacentMatching,
          completesCake: targetExistingCount + targetFreeCapacity === GAME_CONFIG.plateCapacity && adjacentMatching >= targetFreeCapacity };
      }).filter((target) => target.adjacentMatching > 0);
    });
  targets.sort((left, right) =>
    Number(right.completesCake) - Number(left.completesCake)
    || right.targetExistingCount - left.targetExistingCount
    || right.targetFreeCapacity - left.targetFreeCapacity
    || (slotOrder.get(left.targetSlotId) ?? 0) - (slotOrder.get(right.targetSlotId) ?? 0)
    || left.cakeTypeId.localeCompare(right.cakeTypeId));
  for (const target of targets) {
    yield* buildMergeCandidates(state, target.component, target.cakeTypeId, target.targetSlotId, slotOrder);
  }
}

export function findMergeCandidate(state: GameState, originSlotId: SlotId, excludedCakeTypeIds: ReadonlySet<CakeTypeId>): MergeCandidate | null {
  for (const candidate of enumerateMergeCandidates(state, originSlotId, excludedCakeTypeIds)) return candidate;
  return null;
}

export function applyTransfer(state: GameState, transfer: TransferEvent): GameState {
  const capacity = getTransferCapacity(state, transfer.sourceSlotId, transfer.targetSlotId, transfer.cakeTypeId);
  if (!Number.isInteger(transfer.sliceCount) || transfer.sliceCount <= 0 || transfer.sliceCount > capacity) {
    throw new RangeError(`Illegal transfer: ${transfer.sourceSlotId} → ${transfer.targetSlotId}, ${transfer.sliceCount} ${transfer.cakeTypeId} slices (capacity ${capacity})`);
  }
  const slots = state.slots.map((slot) => {
    if (slot.id !== transfer.sourceSlotId && slot.id !== transfer.targetSlotId) return slot;
    if (slot.plate === null) return slot;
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
