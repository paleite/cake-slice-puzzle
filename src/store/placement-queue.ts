import type { ResolutionRequest } from "../game/resolution-request";
import type { GameState, Plate, SlotId } from "../game/types";
import type { Presentation } from "../presentation/model";

export type PlacementCommand = Readonly<{ id: number; plateId: string; targetSlotId: SlotId }>;
export type PlacementRejection = Readonly<{ command: PlacementCommand; reason: "occupied" | "plate-unavailable" | "game-over" | "invalid-destination" }>;

type QueueView = Readonly<{
  game: GameState;
  pendingPlacement: ResolutionRequest | null;
  presentation: Presentation | null;
  placementQueue: readonly PlacementCommand[];
}>;

/** The visible tray deliberately excludes a refill until its predecessor's
 * presentation has completed. Pending placement has already consumed its plate
 * in the preview; queued plates remain visible but reserved. */
export function visibleTray(state: QueueView): readonly Plate[] {
  return state.pendingPlacement?.startState.tray ?? state.presentation?.startState.tray ?? state.game.tray;
}

export function canSelectPlate(state: QueueView, plateId: string): boolean {
  return visibleTray(state).some(plate => plate.id === plateId)
    && !state.placementQueue.some(command => command.plateId === plateId);
}

export function nextAvailablePlate(state: QueueView, preferred: string | null): string | null {
  if (preferred !== null && canSelectPlate(state, preferred)) { return preferred; }
  return visibleTray(state).find(plate => canSelectPlate(state, plate.id))?.id ?? null;
}

/** Only at execution: never call this to decide whether to enqueue. */
export function rejectionReason(game: GameState, command: PlacementCommand): PlacementRejection["reason"] | null {
  if (game.status !== "playing") { return "game-over"; }
  if (!game.tray.some(plate => plate.id === command.plateId)) { return "plate-unavailable"; }
  const target = game.slots.find(slot => slot.id === command.targetSlotId);
  if (target === undefined) { return "invalid-destination"; }
  return target.plate === null ? null : "occupied";
}

export function rejectionMessage(rejection: PlacementRejection): string {
  const { targetSlotId } = rejection.command;
  const slot = "row " + (targetSlotId.charCodeAt(0) - 96) + ", column " + (Number(targetSlotId[1]) + 1);
  switch (rejection.reason) {
    case "occupied": return "Could not place at " + slot + ": still occupied. Plate released.";
    case "plate-unavailable": return "Queued plate is no longer available.";
    case "game-over": return "Game over; queued placement cancelled.";
    case "invalid-destination": return "Queued destination no longer exists.";
  }
}
