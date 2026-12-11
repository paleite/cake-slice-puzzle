import { describe, expect, it } from "vitest";

import { finishPlacement, placePlate } from "./game";
import { generateTray } from "./generator";
import { createEmptySlots } from "./geometry";
import { preparePlacement, resolvePlacement } from "./placement";
import { planResolution } from "./resolver";
import { generateSurvivableTray, searchSurvivableTray } from "./survivable-generator";
import { certifyTraySurvival, type Placement,searchTraySurvival } from "./tray-survival";
import type { CakeTypeId, GameState, Plate, SlotId } from "./types";

function plate(id: string, flavors: CakeTypeId[]): Plate {
  return { id, slices: flavors.map((cakeTypeId) => ({ cakeTypeId })) };
}

function crowded(empty: readonly SlotId[], tray: Plate[] = []): GameState {
  return {
    slots: createEmptySlots().map((slot) => ({ ...slot, plate: empty.includes(slot.id) ? null
      : plate(slot.id, ["chocolate", "chocolate", "chocolate", "orange", "orange", "orange"]) })),
    tray, score: 0, cakesCleared: 0, status: "playing", randomSeed: 42,
  };
}

function resolve(game: GameState, placement: Placement): GameState {
  const placed = preparePlacement(game, placement.plateId, placement.targetSlotId);
  if (placed === null) { throw new Error("Illegal witness placement"); }
  return resolvePlacement(placed, placement.targetSlotId, planResolution(placed, placement.targetSlotId).candidates).state;
}

function replay(game: GameState, witness: readonly Placement[]): GameState {
  return witness.reduce(resolve, game);
}

// Independent exhaustive traversal: no production ordering, memoization,
// space shortcut, deduplication, or budget. Shares only actual game rules.
function referenceSurvival(game: GameState): boolean {
  if (game.status !== "playing" || game.slots.every((slot) => slot.plate !== null)) { return false; }
  if (game.tray.length === 0) { return true; }
  return game.tray.some((candidate) => game.slots.some((slot) =>
    slot.plate === null && referenceSurvival(resolve(game, { plateId: candidate.id, targetSlotId: slot.id }))));
}

/** Historical seed 101 / move 75 fixture, reconstructed with the baseline
 * count model. Freeze the board and RNG state: different optimal resolver
 * tie-breaks legitimately change the preceding game trajectory. */
function seededDeadTray(): GameState {
  const compositions: Partial<Record<SlotId, CakeTypeId[]>> = {
    a0: ["chocolate", "chocolate", "chocolate"],
    a1: ["lemon", "lemon", "lemon", "lemon"],
    a2: ["mint", "mint", "mint", "mint"],
    a3: ["chocolate", "chocolate", "chocolate"],
    b1: ["blueberry", "blueberry", "blueberry", "blueberry"],
    b2: ["lemon", "lemon", "lemon", "lemon"],
    b3: ["strawberry", "strawberry", "strawberry"],
    c0: ["blueberry", "blueberry", "blueberry", "blueberry", "blueberry"],
    c1: ["strawberry", "strawberry", "lemon", "chocolate", "chocolate"],
    c2: ["mint", "mint"],
    c3: ["lemon", "lemon", "lemon", "lemon", "lemon"],
    d0: ["strawberry", "strawberry", "strawberry", "strawberry", "strawberry"],
    d1: ["mint"],
    d2: ["strawberry", "strawberry"],
    d3: ["mint", "mint", "blueberry"],
    e0: ["chocolate", "chocolate", "chocolate"],
    e1: ["lemon", "lemon", "lemon"],
    e2: ["chocolate", "chocolate"],
    e3: ["lemon", "lemon"],
  };
  return {
    ...crowded(["b0"]),
    slots: createEmptySlots().map((slot) => {
      const flavors = compositions[slot.id];
      return { ...slot, plate: flavors === undefined ? null : plate(slot.id, flavors) };
    }),
    score: 3200,
    cakesCleared: 26,
    randomSeed: 3361909139,
  };
}

describe("tray survivability", () => {
  it("certifies a complete distinct-slot witness without search when space suffices", () => {
    const game = crowded(["a0", "a1", "a2", "a3"], [plate("one", ["mint", "mint"]), plate("two", ["lemon", "lemon"]), plate("three", ["mint", "mint"])]);
    const result = certifyTraySurvival(game, 0);
    expect(result.status).toBe("solvable");
    if (result.status !== "solvable") { throw new Error("Expected witness"); }
    expect(result.work).toBe(0);
    expect(result.witness).toHaveLength(3);
    expect(new Set(result.witness.map((move) => move.targetSlotId)).size).toBe(3);
    expect(replay(game, result.witness)).toMatchObject({ tray: [], status: "playing" });
  });

  it("distinguishes exhaustive failure from exhausted budget and cannot survive a full board", () => {
    const game = crowded(["a0"], [plate("one", ["mint", "mint"]), plate("two", ["lemon", "lemon"]), plate("three", ["strawberry", "strawberry"])]);
    expect(certifyTraySurvival(game, 0)).toEqual({ status: "budget-exhausted", work: 0 });
    expect(certifyTraySurvival(game).status).toBe("unsolvable");
    expect(certifyTraySurvival(crowded([])).status).toBe("unsolvable");
    expect(referenceSurvival(game)).toBe(false);
  });

  it("finds the required first placement even when it is not first in the tray", () => {
    const game = crowded(["a0"], [plate("wrong", ["mint", "mint"]), plate("right", ["strawberry", "strawberry"])]);
    game.slots = game.slots.map((slot) => slot.id === "a1" ? { ...slot, plate: plate("five", Array<CakeTypeId>(5).fill("strawberry")) } : slot);
    const result = certifyTraySurvival(game);
    // 5 + 2 strawberry creates one cake with one remaining strawberry;
    // that frees one slot but not enough for the final unrelated plate.
    expect(result.status).toBe("unsolvable");
    game.slots = game.slots.map((slot) => slot.id === "a1" ? { ...slot, plate: plate("four", Array<CakeTypeId>(4).fill("strawberry")) } : slot);
    const ordered = certifyTraySurvival(game);
    expect(ordered.status).toBe("solvable");
    if (ordered.status !== "solvable") { throw new Error("Expected witness"); }
    expect(ordered.witness[0].plateId).toBe("right");
    expect(replay(game, ordered.witness)).toMatchObject({ tray: [], status: "playing" });
    expect(referenceSurvival(game)).toBe(true);
  });

  it("agrees with exhaustive reference traversal on small pressured boards", () => {
    for (const empty of [["a0"], ["a0", "a2"], ["a0", "a2", "a3"]] as const) {
      for (const strawberryCount of [3, 4, 5]) {
        for (const incoming of [2, 3]) {
          const game = crowded(empty, [plate("red", Array<CakeTypeId>(incoming).fill("strawberry")), plate("green", ["mint", "mint"]), plate("red-copy", Array<CakeTypeId>(incoming).fill("strawberry"))]);
          game.slots = game.slots.map((slot) => slot.id === "a1" ? { ...slot, plate: plate("red-base", Array<CakeTypeId>(strawberryCount).fill("strawberry")) } : slot);
          const result = certifyTraySurvival(game);
          expect(result.status).toBe(referenceSurvival(game) ? "solvable" : "unsolvable");
          if (result.status === "solvable") {
            // eslint-disable-next-line vitest/no-conditional-expect -- The exhaustive reference assertion above also verifies unsolvable cases; only solvable results carry a witness.
            expect(replay(game, result.witness)).toMatchObject({ tray: [], status: "playing" });
          }
        }
      }
    }
  });

  it("returns the same answer regardless of how frequently search is resumed", () => {
    const game = crowded(["a0", "a1"], generateTray(1, 0).tray);
    const search = searchTraySurvival(game);
    let next = search.next();
    while (!next.done) { next = search.next(); }
    expect(next.value).toEqual(certifyTraySurvival(game));
  });
});

describe("survivable generation", () => {
  it("accepts the original RNG draw unchanged with four empty slots", () => {
    const game = crowded(["a0", "a1", "a2", "a3"]);
    const original = generateTray(game.randomSeed, game.cakesCleared);
    expect(generateSurvivableTray(game)).toMatchObject({ generated: original, status: "certified", attempts: 1, work: 0 });
  });

  it("constructs a certified emergency tray and advances the RNG across bounded failed attempts", () => {
    const game = crowded(["a0"]);
    const first = generateTray(game.randomSeed, game.cakesCleared);
    const second = generateTray(first.seed, game.cakesCleared);
    const result = generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 0 });
    expect(result).toMatchObject({ generated: { seed: second.seed }, status: "fallback", firstStatus: "budget-exhausted", attempts: 2, work: 0 });
    expect(result.generated.tray.map(candidate => candidate.slices.length)).toEqual([6, 6, 6]);
    expect(replay({ ...game, tray: result.generated.tray }, result.certificate.witness)).toMatchObject({ status: "playing", tray: [] });
    expect(generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 0 })).toEqual(result);
    expect(generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 30_000 }).firstStatus).toBe("unsolvable");
  });

  it("replaces the historical seed 101 dead tray fixture and replays the certified witness", () => {
    // The historical draw used five flavors and at most four slices. The
    // accelerated progression now reaches that generator configuration at 10–14 clears.
    const game = { ...seededDeadTray(), cakesCleared: 14 };
    expect(game.tray).toEqual([]);
    expect(game.slots.filter((slot) => slot.plate === null)).toHaveLength(1);
    const original = generateTray(game.randomSeed, game.cakesCleared);
    expect(certifyTraySurvival({ ...game, tray: original.tray }).status).toBe("unsolvable");
    const result = generateSurvivableTray(game);
    expect(result).toMatchObject({ status: "certified", firstStatus: "unsolvable", attempts: 2 });
    expect(result.generated).toEqual(generateTray(original.seed, game.cakesCleared));
    expect(result.certificate?.status).toBe("solvable");
    if (result.certificate?.status !== "solvable") { throw new Error("Expected witness"); }
    expect(replay({ ...game, tray: result.generated.tray }, result.certificate.witness)).toMatchObject({ tray: [], status: "playing" });
    const search = searchSurvivableTray(game);
    let next = search.next();
    while (!next.done) { next = search.next(); }
    expect(next.value).toEqual(result);
  }, 30_000);

  it("retains the historical board's now-solvable first draw under accelerated progression", () => {
    const game = seededDeadTray();
    const original = generateTray(game.randomSeed, game.cakesCleared);
    const result = generateSurvivableTray(game);
    expect(result).toMatchObject({ generated: original, status: "certified", firstStatus: "solvable", attempts: 1 });
    expect(replay({ ...game, tray: result.generated.tray }, result.certificate.witness)).toMatchObject({ tray: [], status: "playing" });
  });

  it("does not draw a tray or advance the seed after a game-ending last placement", () => {
    const game = crowded(["a0"], [plate("last", ["mint", "mint"])]);
    const result = placePlate(game, "last", "a0");
    expect(result.state).toMatchObject({ status: "game-over", tray: [], randomSeed: game.randomSeed });
    const prepared = preparePlacement(game, "last", "a0");
    if (prepared === null) { throw new Error("Invalid fixture"); }
    expect(finishPlacement(prepared, "a0", [])).toEqual(result);
  });
});
