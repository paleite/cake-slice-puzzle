import { describe, expect, it } from "vitest";

import { placePlate } from "./game";
import { generateTray } from "./generator";
import { createEmptySlots } from "./geometry";
import { getDifficulty } from "./progression";
import { getClearScore, getComboScore } from "./scoring";
import { CAKE_TYPES, type GameState, type Plate } from "./types";

describe("difficulty progression", () => {
  it.each([
    [0, 3, 3], [4, 3, 3], [5, 4, 3], [9, 4, 3], [10, 5, 4],
    [14, 5, 4], [15, 6, 4], [64, 6, 4], [65, 7, 4], [109, 7, 4],
    [110, 8, 4], [1000, 8, 4],
  ])("at %i clears uses %i flavors and at most %i slices", (clears, flavors, maximum) => {
    expect(getDifficulty(clears)).toEqual({ flavorCount: flavors, maximumSlices: maximum, repetitionBiasPercent: 45 });
    const observed = new Set<string>();
    let maximumObserved = 0;
    for (let seed = 0; seed < 200; seed++) {
      const generated = generateTray(seed, clears);
      expect(generateTray(seed, clears)).toEqual(generated);
      for (const plate of generated.tray) {
        expect(plate.slices.length).toBeGreaterThanOrEqual(2);
        expect(plate.slices.length).toBeLessThanOrEqual(maximum);
        maximumObserved = Math.max(maximumObserved, plate.slices.length);
        for (const slice of plate.slices) { observed.add(slice.cakeTypeId); }
      }
    }
    expect([...observed].sort()).toEqual(CAKE_TYPES.slice(0, flavors).sort());
    expect(maximumObserved).toBe(maximum);
  });
});

describe("combo scoring", () => {
  it.each([[0, 0], [1, 100], [2, 500], [3, 3000], [4, 10000], [5, 30000], [6, 50000], [7, 70000]])(
    "%i completions award %i points in total", (count, total) => {
      expect(getComboScore(count)).toBe(total);
      expect(Array.from({ length: count }, (_, index) => getClearScore(index)).reduce((sum, value) => sum + value, 0)).toBe(total);
    },
  );

  it("awards a real double using adjacent plates, then refills by completed cakes rather than points", () => {
    const plate = (id: string, flavors: Plate["slices"][number]["cakeTypeId"][]): Plate => ({ id, slices: flavors.map((cakeTypeId) => ({ cakeTypeId })) });
    const incoming = plate("incoming", ["strawberry", "lemon"]);
    const initial: GameState = {
      slots: createEmptySlots().map((slot) => ({
        ...slot, plate: slot.id === "b0" ? plate("left", Array<"strawberry">(5).fill("strawberry"))
          : slot.id === "b2" ? plate("right", Array<"lemon">(5).fill("lemon")) : null,
      })),
      tray: [incoming], score: 10_000, cakesCleared: 3, status: "playing", randomSeed: 34,
    };
    const result = placePlate(initial, incoming.id, "b1");
    expect(result.state.score).toBe(10_500);
    expect(result.state.cakesCleared).toBe(5);
    expect(result.events.filter((event) => event.type === "clear").map((event) => event.score)).toEqual([100, 400]);
    expect(result.state.tray).toEqual(generateTray(34, 5).tray);
    expect(result.state.randomSeed).toBe(generateTray(34, 5).seed);
  });
});
