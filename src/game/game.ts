import { beginMeasure, endMeasure } from "../lib/performance-recorder";
import { generateTray } from "./generator";
import { createEmptySlots, getAdjacentSlotIds } from "./geometry";
import { type PlacementResult,preparePlacement, resolvePlacement } from "./placement";
import { planResolution } from "./resolver";
import { type GeneratedTray,generateSurvivableTray } from "./survivable-generator";
export type { PlacementResult } from "./placement";
export { preparePlacement } from "./placement";
import type { MergeCandidate } from "./transfers";
import type { GameState, Plate, SlotId } from "./types";

// Keep the original compact opening when it is already settled. Otherwise
// use a centered checkerboard layout: none of its three slots are neighbors.
// The generated plates and RNG stream remain unchanged.
function openingLayout(plates: readonly Plate[]): readonly SlotId[] {
  const compact: readonly SlotId[] = ["b1", "b2", "c1"];
  const hasMatchingNeighbors = plates.some((plate, index) =>
    plates.some((neighbor, neighborIndex) =>
      getAdjacentSlotIds(compact[index]).includes(compact[neighborIndex])
      && plate.slices.some((slice) => neighbor.slices.some((other) => other.cakeTypeId === slice.cakeTypeId))));
  return hasMatchingNeighbors ? ["b1", "c2", "d1"] : compact;
}

export function createNewGame(seed: number): GameState {
  const opening = generateTray(seed, 0);
  const generated = generateTray(opening.seed, 0);
  const openingSlotIds = openingLayout(opening.tray);
  return {
    slots: createEmptySlots().map((slot) => {
      const openingIndex = openingSlotIds.indexOf(slot.id);
      return openingIndex === -1 ? slot : { ...slot, plate: opening.tray[openingIndex] };
    }),
    tray: generated.tray,
    score: 0,
    cakesCleared: 0,
    status: "playing",
    randomSeed: generated.seed,
  };
}

/** Commit only after the replacement tray (if required) is available.
 * Worker and synchronous callers use the identical generation policy. */
export function finishPlacement(placedState: GameState, targetSlotId: SlotId, candidates: readonly MergeCandidate[], refill?: GeneratedTray): PlacementResult {
  const replaySpan = beginMeasure();
  const result = resolvePlacement(placedState, targetSlotId, candidates);
  endMeasure("game.replayResolution", replaySpan);
  const state = result.state;
  if (state.status !== "playing" || state.tray.length !== 0) { return result; }
  const refillSpan = beginMeasure();
  const generated = refill ?? generateSurvivableTray(state).generated;
  if (refill === undefined) { endMeasure("game.synchronousRefill", refillSpan); }
  return { ...result, state: { ...state, tray: generated.tray, randomSeed: generated.seed } };
}

export function placePlate(state: GameState, plateId: string, targetSlotId: SlotId): PlacementResult {
  const placedState = preparePlacement(state, plateId, targetSlotId);
  if (placedState === null) { return { state, events: [], steps: [], startState: state }; }
  return finishPlacement(placedState, targetSlotId, planResolution(placedState, targetSlotId).candidates);
}
