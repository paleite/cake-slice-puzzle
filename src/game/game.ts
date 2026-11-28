import { createEmptySlots } from "./geometry";
import { generateTray } from "./generator";
import { planResolution, replayResolution } from "./resolver";
import type { MergeCandidate } from "./transfers";
import type { GameEvent, GameState, ResolveStep, SlotId } from "./types";

export function createNewGame(seed: number): GameState {
  const opening = generateTray(seed, 0);
  const generated = generateTray(opening.seed, 0);
  const openingSlotIds = ["b1", "b2", "c1"] as const;
  return {
    slots: createEmptySlots().map((slot) => {
      const openingIndex = openingSlotIds.indexOf(slot.id as typeof openingSlotIds[number]);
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
    const generated = generateTray(nextState.randomSeed, nextState.score);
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
