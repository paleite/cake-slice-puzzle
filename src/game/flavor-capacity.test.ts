import { describe, expect, it } from "vitest";

import { GAME_CONFIG } from "./config";
import { createNewGame, placePlate } from "./game";
import { createEmptySlots } from "./geometry";
import { encodeBoard, plateInfo } from "./resolution-board";
import { generateSurvivableTray } from "./survivable-generator";
import { CAKE_TYPES, type CakeTypeId, type GameState } from "./types";

describe("eight flavors, six slices", () => {
  it("encodes every legal composition without collisions or count corruption", () => {
    const seen = new Set<number>();
    const initial = createNewGame(42);
    const visit = (counts: number[], remaining: number): void => {
      if (counts.length < CAKE_TYPES.length) {
        for (let count = 0; count <= remaining; count++) { visit([...counts, count], remaining - count); }
        return;
      }
      const slices = counts.flatMap((count, index) => Array.from({ length: count }, () => ({ cakeTypeId: CAKE_TYPES[index] })));
      const state = { ...initial, slots: createEmptySlots().map(slot => slot.id === "a0" ? { ...slot, plate: { id: "test", slices } } : slot) };
      const { board } = encodeBoard(state, "a0");
      const encoded = board[0];
      expect(seen.has(encoded)).toBe(false);
      seen.add(encoded);
      expect(plateInfo(encoded).counts).toEqual(counts);
      expect(plateInfo(encoded).total).toBe(slices.length);
    };
    visit([], GAME_CONFIG.plateCapacity);
    expect(seen.size).toBe(3003);
  });

  it("resolves a double of the two new flavors with the original score and capacity rules", () => {
    const initial: GameState = {
      ...createNewGame(42),
      cakesCleared: 110,
      slots: createEmptySlots().map(slot => {
        const flavor: CakeTypeId | null = slot.id === "b0" ? "vanilla" : slot.id === "b2" ? "red-velvet" : null;
        return flavor === null ? slot : { ...slot, plate: { id: slot.id, slices: Array.from({ length: 5 }, () => ({ cakeTypeId: flavor })) } };
      }),
      tray: [{ id: "both", slices: [{ cakeTypeId: "vanilla" }, { cakeTypeId: "red-velvet" }] }],
    };
    const result = placePlate(initial, "both", "b1");
    expect(result.state.cakesCleared).toBe(112);
    expect(result.state.score).toBe(500);
    expect(result.state.bombCharges).toBe(1);
    expect(result.state.slots.every(slot => slot.plate === null)).toBe(true);
    expect(result.events.filter(event => event.type === "clear").map(event => event.cakeTypeId).sort()).toEqual(["red-velvet", "vanilla"]);
  });

  it("certifies refills at both new milestones while preserving the six-slice limit", () => {
    for (const cakesCleared of [65, 110]) {
      const state = { ...createNewGame(42), cakesCleared, tray: [] };
      const generated = generateSurvivableTray(state);
      expect(generated.certificate.status).toBe("solvable");
      expect(generated.generated.tray).toHaveLength(GAME_CONFIG.traySize);
      expect(generated.generated.tray.every(plate => plate.slices.length <= GAME_CONFIG.plateCapacity)).toBe(true);
    }
  });
});
