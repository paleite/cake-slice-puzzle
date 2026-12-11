import { describe, expect, it } from "vitest";

import { awardComboCharges, bombInventory, detonateBomb } from "./bombs";
import { placePlate } from "./game";
import { createEmptySlots } from "./geometry";
import { preparePlacement, resolvePlacement } from "./placement";
import { planResolution } from "./resolver";
import { generateSurvivableTray } from "./survivable-generator";
import type { GameState } from "./types";

function crowded(): GameState {
  return {
    slots: createEmptySlots().map(slot => ({ ...slot, plate: slot.id === "a0" ? null : { id: slot.id, slices: [{ cakeTypeId: "orange" }] } })),
    tray: [], score: 200, cakesCleared: 2, status: "playing", randomSeed: 42, bombCharges: 10,
  };
}

describe("earned bombs", () => {
  it("accumulates combo charges, discards overflow and never rewards singles", () => {
    const game = { ...crowded(), bombCharges: 0 };
    const double = awardComboCharges(game, 2);
    const triple = awardComboCharges(double, 3);
    const nine = awardComboCharges(triple, 4);
    const full = awardComboCharges(nine, 2);
    expect(awardComboCharges(game, 1)).toBe(game);
    expect(bombInventory(double)).toEqual({ bombs: 0, charges: 1 });
    expect(bombInventory(triple)).toEqual({ bombs: 0, charges: 4 });
    expect(bombInventory(nine)).toEqual({ bombs: 0, charges: 9 });
    expect(bombInventory(full)).toEqual({ bombs: 1, charges: 0 });
    expect(awardComboCharges(nine, 4)).toEqual(full);
    expect(awardComboCharges(full, 4)).toEqual(full);
  });

  it("clears exactly the orthogonal cross without scoring or consuming the tray", () => {
    const game = crowded();
    const blasted = detonateBomb(game, "c1");
    expect(blasted?.slots.filter(slot => slot.plate === null).map(slot => slot.id)).toEqual(["a0", "b1", "c0", "c1", "c2", "d1"]);
    expect(blasted).toMatchObject({ score: game.score, cakesCleared: game.cakesCleared, tray: game.tray, randomSeed: game.randomSeed, bombCharges: 0 });
    expect(game.bombCharges).toBe(10);
  });

  it("rejects terminal, empty-blast and unearned actions", () => {
    const game = crowded();
    expect(detonateBomb({ ...game, status: "game-over" }, "c1")).toBeNull();
    expect(detonateBomb({ ...game, bombCharges: 9 }, "c1")).toBeNull();
    expect(detonateBomb({ ...game, slots: createEmptySlots() }, "c1")).toBeNull();
  });

  it("ends the game on a full board even with unused bombs", () => {
    const game = { ...crowded(), tray: [{ id: "last", slices: [{ cakeTypeId: "mint" as const }] }] };
    const result = placePlate(game, "last", "a0");
    expect(result.state).toMatchObject({ status: "game-over", bombCharges: 10 });
    expect(detonateBomb(result.state, "c1")).toBeNull();
  });

  it("does not certify with a partial inventory, even at nine charges", () => {
    const game = { ...crowded(), bombCharges: 9 };
    const result = generateSurvivableTray(game, { maximumCandidates: 1, maximumWork: 0 });
    expect(result.bombTargetSlotId).toBeUndefined();
    expect(result.status).toBe("fallback");
    expect(result.certificate.status).toBe("solvable");
    expect(game.bombCharges).toBe(9);
  });

  it("certifies the original candidate with an owned bomb without spending it", () => {
    const game = crowded();
    const result = generateSurvivableTray(game, { maximumCandidates: 1, maximumWork: 0 });
    expect(result.bombTargetSlotId).toBe("c1");
    expect(result.status).toBe("certified");
    const blasted = detonateBomb({ ...game, tray: result.generated.tray }, "c1");
    if (blasted === null) { throw new Error("Expected a legal blast"); }
    const final = result.certificate.witness.reduce((state, move) => {
      const placed = preparePlacement(state, move.plateId, move.targetSlotId);
      if (placed === null) { throw new Error("Invalid witness"); }
      return resolvePlacement(placed, move.targetSlotId, planResolution(placed, move.targetSlotId).candidates).state;
    }, blasted);
    expect(final).toMatchObject({ status: "playing", tray: [] });
    expect(game.bombCharges).toBe(10);
  });
});
