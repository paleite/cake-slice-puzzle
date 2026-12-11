import { getAdjacentSlotIds, SLOT_LAYOUT } from "./geometry";
import type { GameState, SlotId } from "./types";

export const CHARGES_PER_BOMB = 10;
export const MAX_BOMBS = 1;
export const MAX_BOMB_CHARGES = CHARGES_PER_BOMB * MAX_BOMBS;

export function bombInventory(game: Pick<GameState, "bombCharges">) {
  const total = game.bombCharges ?? 0;
  return { bombs: Math.floor(total / CHARGES_PER_BOMB), charges: total % CHARGES_PER_BOMB };
}

/** One reward per resolved placement, not per intermediate animation step. */
export function awardComboCharges(game: GameState, cleared: number): GameState {
  const reward = cleared >= 4 ? 5 : cleared === 3 ? 3 : cleared === 2 ? 1 : 0;
  if (reward === 0) { return game; }
  return { ...game, bombCharges: Math.min(MAX_BOMB_CHARGES, (game.bombCharges ?? 0) + reward) };
}

export function blastSlots(target: SlotId): readonly SlotId[] {
  return [target, ...getAdjacentSlotIds(target)];
}

export function canDetonate(game: GameState, target: SlotId): boolean {
  return game.status === "playing" && bombInventory(game).bombs > 0
    && SLOT_LAYOUT.some(slot => slot.id === target)
    && game.slots.some(slot => slot.plate !== null && blastSlots(target).includes(slot.id));
}

/** A bomb is an atomic, non-scoring board edit; it never consumes a tray plate. */
export function detonateBomb(game: GameState, target: SlotId): GameState | null {
  if (!canDetonate(game, target)) { return null; }
  const affected = blastSlots(target);
  return {
    ...game,
    bombCharges: (game.bombCharges ?? 0) - CHARGES_PER_BOMB,
    slots: game.slots.map(slot => affected.includes(slot.id) ? { ...slot, plate: null } : slot),
  };
}
