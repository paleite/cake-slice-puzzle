import { createEmptySlots, getAdjacentSlotIds } from "./geometry";
import { generateTray } from "./generator";
import { planResolution, replayResolution } from "./resolver";
import type { MergeCandidate } from "./transfers";
import type { GameEvent, GameState, Plate, ResolveStep, SlotId } from "./types";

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

export type PlacementResult = {
  state: GameState;
  events: GameEvent[];
  steps: ResolveStep[];
  startState: GameState;
};

export function preparePlacement(state: GameState, plateId: string, targetSlotId: SlotId): GameState | null {
  if (state.status !== "playing") return null;
  const plate = state.tray.find((candidate) => candidate.id === plateId);
  const targetSlot = state.slots.find((slot) => slot.id === targetSlotId);
  if (plate === undefined || targetSlot === undefined || targetSlot.plate !== null) {
    return null;
  }

  return {
    ...state,
    slots: state.slots.map((slot) => slot.id === targetSlotId ? { ...slot, plate } : slot),
    tray: state.tray.filter((candidate) => candidate.id !== plateId),
  };
}

export function finishPlacement(placedState: GameState, targetSlotId: SlotId, candidates: readonly MergeCandidate[]): PlacementResult {
  const resolved = replayResolution(placedState, targetSlotId, candidates);
  let nextState = resolved.state;

  if (nextState.tray.length === 0) {
    const generated = generateTray(nextState.randomSeed, nextState.cakesCleared);
    nextState = { ...nextState, tray: generated.tray, randomSeed: generated.seed };
  }

  const boardIsFull = nextState.slots.every((slot) => slot.plate !== null);
  if (boardIsFull) nextState = { ...nextState, status: "game-over" };

  return { state: nextState, events: resolved.events, steps: resolved.steps, startState: placedState };
}

export function placePlate(state: GameState, plateId: string, targetSlotId: SlotId): PlacementResult {
  const placedState = preparePlacement(state, plateId, targetSlotId);
  if (placedState === null) return { state, events: [], steps: [], startState: state };
  return finishPlacement(placedState, targetSlotId, planResolution(placedState, targetSlotId).candidates);
}
