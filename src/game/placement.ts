import { awardComboCharges } from "./bombs";
import { replayResolution } from "./resolver";
import type { MergeCandidate } from "./transfers";
import type { GameEvent, GameState, ResolveStep, SlotId } from "./types";

export type PlacementResult = {
  state: GameState;
  events: GameEvent[];
  steps: ResolveStep[];
  startState: GameState;
};

export function preparePlacement(state: GameState, plateId: string, targetSlotId: SlotId): GameState | null {
  if (state.status !== "playing") { return null; }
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

/** Resolve exactly one placement without drawing another tray. The empty
 * tray is an internal intermediate state, not a committed playing game. */
export function resolvePlacement(placedState: GameState, targetSlotId: SlotId, candidates: readonly MergeCandidate[]): PlacementResult {
  const resolved = replayResolution(placedState, targetSlotId, candidates);
  const rewarded = awardComboCharges(resolved.state, resolved.state.cakesCleared - placedState.cakesCleared);
  const state = rewarded.slots.every((slot) => slot.plate !== null)
    ? { ...rewarded, status: "game-over" as const } : rewarded;
  return { state, events: resolved.events, steps: resolved.steps, startState: placedState };
}
