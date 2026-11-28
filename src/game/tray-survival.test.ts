import { describe, expect, it } from "vitest";
import { createNewGame, finishPlacement, placePlate } from "./game";
import { generateTray } from "./generator";
import { createEmptySlots } from "./geometry";
import { preparePlacement, resolvePlacement } from "./placement";
import { randomInteger } from "./random";
import { planResolution } from "./resolver";
import { generateSurvivableTray, searchSurvivableTray } from "./survivable-generator";
import { certifyTraySurvival, searchTraySurvival, type Placement } from "./tray-survival";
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
  if (placed === null) throw new Error("Illegal witness placement");
  return resolvePlacement(placed, placement.targetSlotId, planResolution(placed, placement.targetSlotId).candidates).state;
}

function replay(game: GameState, witness: readonly Placement[]): GameState {
  return witness.reduce(resolve, game);
}

// Independent exhaustive traversal: no production ordering, memoization,
// space shortcut, deduplication, or budget. Shares only actual game rules.
function referenceSurvival(game: GameState): boolean {
  if (game.status !== "playing" || game.slots.every((slot) => slot.plate !== null)) return false;
  if (game.tray.length === 0) return true;
  return game.tray.some((candidate) => game.slots.some((slot) =>
    slot.plate === null && referenceSurvival(resolve(game, { plateId: candidate.id, targetSlotId: slot.id }))));
}

/** Reproduce a real one-slot dead tray from the baseline experiment. No
 * manipulated board or tray: use the original generator after each move. */
function seededDeadTray(): GameState {
  let game = createNewGame(101);
  let seed = (101 ^ 0xabcdef) >>> 0;
  for (let move = 0; move < 75; move++) {
    const empty = game.slots.filter((slot) => slot.plate === null);
    const slotChoice = randomInteger(seed, 0, empty.length - 1);
    const plateChoice = randomInteger(slotChoice.seed, 0, game.tray.length - 1);
    seed = plateChoice.seed;
    game = resolve(game, { plateId: game.tray[plateChoice.value].id, targetSlotId: empty[slotChoice.value].id });
    if (game.tray.length === 0 && game.status === "playing" && move < 74) {
      const generated = generateTray(game.randomSeed, game.cakesCleared);
      game = { ...game, tray: generated.tray, randomSeed: generated.seed };
    }
  }
  return game;
}

describe("tray survivability", () => {
  it("certifies a complete distinct-slot witness without search when space suffices", () => {
    const game = crowded(["a0", "a1", "a2", "a3"], [plate("one", ["mint", "mint"]), plate("two", ["lemon", "lemon"]), plate("three", ["mint", "mint"])]);
    const result = certifyTraySurvival(game, 0);
    expect(result.status).toBe("solvable");
    if (result.status !== "solvable") throw new Error("Expected witness");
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
    if (ordered.status !== "solvable") throw new Error("Expected witness");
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
          if (result.status === "solvable") expect(replay(game, result.witness)).toMatchObject({ tray: [], status: "playing" });
        }
      }
    }
  });

  it("returns the same answer regardless of how frequently search is resumed", () => {
    const game = crowded(["a0", "a1"], generateTray(1, 0).tray);
    const search = searchTraySurvival(game);
    let next = search.next();
    while (!next.done) next = search.next();
    expect(next.value).toEqual(certifyTraySurvival(game));
  });
});

describe("survivable generation", () => {
  it("accepts the original RNG draw unchanged with four empty slots", () => {
    const game = crowded(["a0", "a1", "a2", "a3"]);
    const original = generateTray(game.randomSeed, game.cakesCleared);
    expect(generateSurvivableTray(game)).toMatchObject({ generated: original, status: "certified", attempts: 1, work: 0 });
  });

  it("retains the original candidate but advances the RNG across bounded failed attempts", () => {
    const game = crowded(["a0"]);
    const first = generateTray(game.randomSeed, game.cakesCleared);
    const second = generateTray(first.seed, game.cakesCleared);
    const result = generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 0 });
    expect(result).toEqual({ generated: { tray: first.tray, seed: second.seed }, status: "fallback", firstStatus: "budget-exhausted", attempts: 2, work: 0, certificate: null });
    expect(generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 0 })).toEqual(result);
    expect(generateSurvivableTray(game, { maximumCandidates: 2, maximumWork: 30_000 }).firstStatus).toBe("unsolvable");
  });

  it("replaces the real seed 101 dead tray after move 75 and replays the certified witness", () => {
    const game = seededDeadTray();
    expect(game.tray).toEqual([]);
    expect(game.slots.filter((slot) => slot.plate === null)).toHaveLength(1);
    const original = generateTray(game.randomSeed, game.cakesCleared);
    expect(certifyTraySurvival({ ...game, tray: original.tray }).status).toBe("unsolvable");
    const result = generateSurvivableTray(game);
    expect(result).toMatchObject({ status: "certified", firstStatus: "unsolvable", attempts: 2 });
    expect(result.generated).toEqual(generateTray(original.seed, game.cakesCleared));
    expect(result.certificate?.status).toBe("solvable");
    if (result.certificate?.status !== "solvable") throw new Error("Expected witness");
    expect(replay({ ...game, tray: result.generated.tray }, result.certificate.witness)).toMatchObject({ tray: [], status: "playing" });
    const search = searchSurvivableTray(game);
    let next = search.next();
    while (!next.done) next = search.next();
    expect(next.value).toEqual(result);
  }, 30_000);

  it("does not draw a tray or advance the seed after a game-ending last placement", () => {
    const game = crowded(["a0"], [plate("last", ["mint", "mint"])]);
    const result = placePlate(game, "last", "a0");
    expect(result.state).toMatchObject({ status: "game-over", tray: [], randomSeed: game.randomSeed });
    const prepared = preparePlacement(game, "last", "a0");
    if (prepared === null) throw new Error("Invalid fixture");
    expect(finishPlacement(prepared, "a0", [])).toEqual(result);
  });
});
