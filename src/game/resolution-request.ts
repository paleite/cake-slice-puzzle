import { GAME_CONFIG } from "./config";
import { getAdjacentSlotIds } from "./geometry";
import { preparePlacement } from "./placement";
import { CAKE_TYPES, type GameState, type SlotId } from "./types";

export type ResolutionRequest = Readonly<{ startState: GameState; targetSlotId: SlotId }>;

export function resolutionKey({ startState, targetSlotId }: ResolutionRequest): string {
  // Only the board's ordered flavor counts and origin affect the planner.
  // Score, IDs, tray order and RNG are deliberately excluded.
  return targetSlotId + ":" + startState.slots.map((slot) =>
    slot.id + ":" + CAKE_TYPES.map((flavor) =>
      slot.plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0).join("")).join("|");
}

export function matchingCounts({ startState, targetSlotId }: ResolutionRequest) {
  const byId = new Map(startState.slots.map((slot) => [slot.id, slot.plate]));
  const origin = byId.get(targetSlotId);
  let matching = 0;
  let possibleClears = 0;
  let immediate = 0;
  let matchingTypes = 0;
  for (const flavor of CAKE_TYPES) {
    const originCount = origin?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0;
    if (originCount === 0) { continue; }
    const visited = new Set([targetSlotId]);
    const pending = [targetSlotId];
    let total = originCount;
    for (let index = 0; index < pending.length; index++) {
      for (const neighbor of getAdjacentSlotIds(pending[index])) {
        if (visited.has(neighbor)) { continue; }
        visited.add(neighbor);
        const count = byId.get(neighbor)?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0;
        if (count === 0) { continue; }
        pending.push(neighbor);
        total += count;
      }
    }
    if (total > originCount) { matchingTypes++; }
    if (getAdjacentSlotIds(targetSlotId).some((id) => {
      const plate = byId.get(id);
      return plate !== null && plate !== undefined && plate.slices.length > 0
        && plate.slices.every((slice) => slice.cakeTypeId === flavor)
        && plate.slices.length + originCount >= GAME_CONFIG.plateCapacity;
    })) {immediate++;}
    matching += total - originCount;
    possibleClears += Math.floor(total / GAME_CONFIG.plateCapacity);
  }
  return { matching, possibleClears, immediate, matchingTypes };
}

/** With no origin-connected matching neighbor no transfer is possible.
 * Mandatory clears (including loaded complete plates) still happen in replay. */
export function hasMatchingNeighbor(request: ResolutionRequest): boolean {
  const { startState, targetSlotId } = request;
  const flavors = new Set(startState.slots.find((slot) => slot.id === targetSlotId)?.plate?.slices.map((slice) => slice.cakeTypeId) ?? []);
  return getAdjacentSlotIds(targetSlotId).some((neighbor) =>
    startState.slots.find((slot) => slot.id === neighbor)?.plate?.slices.some((slice) => flavors.has(slice.cakeTypeId)) ?? false);
}

export function prioritizePlacements(game: GameState, selectedPlateId: string | null): ResolutionRequest[] {
  if (game.status !== "playing") { return []; }
  const candidates = game.tray.flatMap((plate) => game.slots.flatMap((slot) => {
    if (slot.plate !== null) { return []; }
    const startState = preparePlacement(game, plate.id, slot.id);
    if (startState === null) { return []; }
    const request: ResolutionRequest = { startState, targetSlotId: slot.id };
    // A trivial last placement can still require expensive tray validation.
    if (!hasMatchingNeighbor(request) && (game.tray.length !== 1 || game.slots.filter((candidateSlot) => candidateSlot.plate === null).length > GAME_CONFIG.traySize + 1)) { return []; }
    return [{ request, selected: Number(plate.id === selectedPlateId), ...matchingCounts(request) }];
  }));
  candidates.sort((left, right) => right.selected - left.selected
    || right.possibleClears - left.possibleClears || right.matching - left.matching);
  const unique = new Map<string, ResolutionRequest>();
  for (const { request } of candidates) {
    const key = resolutionKey(request);
    if (!unique.has(key)) { unique.set(key, request); }
  }
  return [...unique.values()];
}
