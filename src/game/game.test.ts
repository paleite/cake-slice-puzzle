import { describe, expect, it } from "vitest";

import { isCompletePlate } from "./completion";
import { createNewGame, placePlate } from "./game";
import { generateTray } from "./generator";
import { planResolution } from "./resolver";

describe("new game opening invariants", () => {
  it("keeps all three generated lemon plates in seed 576 without automatic clears", () => {
    const game = createNewGame(576);
    const occupied = game.slots.filter((slot) => slot.plate !== null);
    expect(occupied.map((slot) => slot.id)).toEqual(["b1", "c2", "d1"]);
    expect(occupied.map((slot) => slot.plate?.slices.length)).toEqual([3, 2, 3]);
    expect(occupied.every((slot) => slot.plate?.slices.every((slice) => slice.cakeTypeId === "lemon"))).toBe(true);
    expect(game.score).toBe(0);
    expect(game.cakesCleared).toBe(0);
    for (const slot of occupied) {
      expect(planResolution(game, slot.id).candidates).toEqual([]);
    }
  });

  it("starts 10000 deterministic seeds with three settled plates and an unchanged tray and RNG stream", () => {
    let compactCount = 0;
    let separatedCount = 0;
    for (let seed = 0; seed < 10_000; seed++) {
      const opening = generateTray(seed, 0);
      const next = generateTray(opening.seed, 0);
      const game = createNewGame(seed);
      const occupied = game.slots.filter((slot) => slot.plate !== null);
      expect(occupied).toHaveLength(3);
      expect(occupied.map((slot) => slot.plate)).toEqual(opening.tray);
      expect(game.tray).toEqual(next.tray);
      expect(game.randomSeed).toBe(next.seed);
      expect(game.score).toBe(0);
      expect(game.cakesCleared).toBe(0);
      expect(game.status).toBe("playing");
      expect(createNewGame(seed)).toEqual(game);
      for (const slot of occupied) {
        if (slot.plate === null) { throw new Error("Expected opening plate"); }
        expect(isCompletePlate(slot.plate)).toBe(false);
        for (const neighbor of occupied) {
          // Independent coordinate check; do not share the layout's adjacency helper.
          if (Math.abs(slot.row - neighbor.row) + Math.abs(slot.column - neighbor.column) !== 1) { continue; }
          const neighborTypes = new Set(neighbor.plate?.slices.map((slice) => slice.cakeTypeId));
          expect(slot.plate.slices.some((slice) => neighborTypes.has(slice.cakeTypeId))).toBe(false);
        }
      }
      if (occupied.some((slot) => slot.id === "b2")) { compactCount++; }
      else { separatedCount++; }
    }
    expect(compactCount).toBeGreaterThan(0);
    expect(separatedCount).toBeGreaterThan(0);
  }, 30_000);
});

describe("placePlate resolution invariants", () => {
  it("terminates seeded playthroughs with structurally valid plates", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      let game = createNewGame(seed);

      for (let move = 0; move < 150 && game.status === "playing"; move += 1) {
        const targetSlot = game.slots.find((slot) => slot.plate === null);
        const plate = game.tray[0];
        if (targetSlot === undefined || plate === undefined) { break; }

        game = placePlate(game, plate.id, targetSlot.id).state;

        for (const slot of game.slots) {
          if (slot.plate === null) { continue; }
          expect(slot.plate.slices.length).toBeLessThanOrEqual(6);
          expect(isCompletePlate(slot.plate)).toBe(false);
        }
      }
    }
  }, 60_000);
});
