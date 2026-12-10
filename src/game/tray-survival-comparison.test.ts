import { expect, it } from "vitest";

import { detonateBomb } from "./bombs";
import { createNewGame, placePlate } from "./game";
import { generateTray } from "./generator";
import { preparePlacement, resolvePlacement } from "./placement";
import { randomInteger } from "./random";
import { matchingCounts } from "./resolution-request";
import { planResolution } from "./resolver";
import { generateSurvivableTray } from "./survivable-generator";
import { certifyTraySurvival, type Placement } from "./tray-survival";
import type { GameState } from "./types";

const emptyCount = (game: GameState) => game.slots.filter((slot) => slot.plate === null).length;

function resolve(game: GameState, move: Placement): GameState {
  const placed = preparePlacement(game, move.plateId, move.targetSlotId);
  if (placed === null) { throw new Error("Invalid move"); }
  return resolvePlacement(placed, move.targetSlotId, planResolution(placed, move.targetSlotId).candidates).state;
}

function randomMove(game: GameState, seed: number) {
  const empty = game.slots.filter((slot) => slot.plate === null);
  const slot = randomInteger(seed, 0, empty.length - 1);
  const plate = randomInteger(slot.seed, 0, game.tray.length - 1);
  return { move: { plateId: game.tray[plate.value].id, targetSlotId: empty[slot.value].id }, seed: plate.seed };
}

function originalRefill(game: GameState): GameState {
  const generated = generateTray(game.randomSeed, game.cakesCleared);
  return { ...game, tray: generated.tray, randomSeed: generated.seed };
}

function run(seed: number, filtered: boolean, sample?: (game: GameState, move: number) => void) {
  let game = createNewGame(seed);
  let selectionSeed = (seed ^ 0xabcdef) >>> 0;
  let moves = 0;
  let deadTrays = 0;
  let unknownTrays = 0;
  let lastTrayStatus = "solvable";
  let doubles = 0;
  let triples = 0;
  while (moves < 120 && game.status === "playing") {
    const selection = randomMove(game, selectionSeed);
    selectionSeed = selection.seed;
    const previousCleared = game.cakesCleared;
    if (filtered) { game = placePlate(game, selection.move.plateId, selection.move.targetSlotId).state; }
    else { game = resolve(game, selection.move); }
    moves++;
    const cleared = game.cakesCleared - previousCleared;
    doubles += Number(cleared === 2);
    triples += Number(cleared >= 3);
    if (game.status !== "playing") { break; }
    if (moves % 3 === 0) {
      if (!filtered) {
        sample?.(game, moves);
        game = originalRefill(game);
      }
      if (emptyCount(game) <= 3) {
        lastTrayStatus = certifyTraySurvival(game).status;
        deadTrays += Number(lastTrayStatus === "unsolvable");
        unknownTrays += Number(lastTrayStatus === "budget-exhausted");
      } else { lastTrayStatus = "solvable"; }
    }
  }
  return { moves, score: game.score, doubles, triples, deadTrays, unknownTrays, unavoidableLoss: game.status === "game-over" && lastTrayStatus === "unsolvable" ? 1 : 0 };
}

function greedyMove(game: GameState, seed: number) {
  const options = game.tray.flatMap((plate) => game.slots.flatMap((slot) => {
    if (slot.plate !== null) { return []; }
    const startState = preparePlacement(game, plate.id, slot.id);
    if (startState === null) { throw new Error("Invalid move"); }
    const counts = matchingCounts({ startState, targetSlotId: slot.id });
    return [{ move: { plateId: plate.id, targetSlotId: slot.id }, priority: counts.possibleClears * 1000 + counts.immediate * 100 + counts.matchingTypes * 15 + counts.matching }];
  })).sort((left, right) => right.priority - left.priority);
  const pick = randomInteger(seed, 0, options.filter((option) => option.priority === options[0].priority).length - 1);
  return { move: options[pick.value].move, seed: pick.seed };
}

function survives(game: GameState, strategy: "random" | "greedy" | "planning", seed: number): boolean {
  if (strategy === "planning") {
    const result = certifyTraySurvival(game);
    if (result.status !== "solvable") { return false; }
    const final = result.witness.reduce(resolve, game);
    return final.status === "playing" && final.tray.length === 0;
  }
  while (game.status === "playing" && game.tray.length !== 0) {
    const selection = strategy === "random" ? randomMove(game, seed) : greedyMove(game, seed);
    seed = selection.seed;
    game = resolve(game, selection.move);
  }
  return game.status === "playing" && game.tray.length === 0;
}

it("compares production refill against unfiltered generation on paired seeds and congested boards", () => {
  const baseline: ReturnType<typeof run>[] = [];
  const filtered: ReturnType<typeof run>[] = [];
  for (let seed = 1; seed <= 30; seed++) {
    baseline.push(run(seed, false));
    filtered.push(run(seed, true));
  }
  function totals(records: typeof baseline) {
    return Object.fromEntries(Object.keys(records[0]).map((key) => [key, records.reduce((sum, record) => sum + record[key as keyof typeof record], 0)]));
  }
  console.info("Production tray comparison (30 paired seeds, 120-move cap):", JSON.stringify({ baseline: totals(baseline), filtered: totals(filtered) }));
  const samples = new Map<number, { game: GameState; seed: number }[]>([[1, []], [2, []], [3, []]]);
  for (let seed = 101; seed <= 250; seed++) {
    run(seed, false, (game, move) => {
      const stratum = samples.get(emptyCount(game));
      if (stratum !== undefined && stratum.length < 20) { stratum.push({ game, seed: seed * 1000 + move }); }
    });
    if ([...samples.values()].every((stratum) => stratum.length === 20)) { break; }
  }
  const timings: number[] = [];
  const rows = [];
  for (const [empty, stratum] of samples) {
    expect(stratum).toHaveLength(20);
    const row = { empty, bombCertified: 0, boards: stratum.length, originalUnsolvable: 0, filteredUnsolvable: 0, unknown: 0, replacements: 0, fallbacks: 0, random: [0, 0], greedy: [0, 0], planning: [0, 0] };
    for (const { game, seed } of stratum) {
      const original = originalRefill(game);
      const started = performance.now();
      const result = generateSurvivableTray(game);
      timings.push(performance.now() - started);
      const replacement = { ...game, tray: result.generated.tray, randomSeed: result.generated.seed };
      row.originalUnsolvable += Number(result.firstStatus === "unsolvable");
      const certifiedStart = result.bombTargetSlotId === undefined ? replacement : detonateBomb(replacement, result.bombTargetSlotId);
      if (certifiedStart === null) { throw new Error("Invalid bomb certificate"); }
      row.bombCertified += Number(result.bombTargetSlotId !== undefined);
      row.filteredUnsolvable += Number(certifyTraySurvival(certifiedStart).status === "unsolvable");
      row.unknown += Number(result.firstStatus === "budget-exhausted");
      row.replacements += Number(result.attempts > 1 && result.status === "certified");
      row.fallbacks += Number(result.status === "fallback");
      for (const strategy of ["random", "greedy", "planning"] as const) {
        row[strategy][0] += Number(survives(original, strategy, seed));
        row[strategy][1] += Number(survives(strategy === "planning" ? certifiedStart : replacement, strategy, seed));
      }
      // Every issued tray has a witness, including bomb and emergency fallback.
      expect(result.certificate.witness.reduce(resolve, certifiedStart)).toMatchObject({ status: "playing", tray: [] });
    }
    expect(row.filteredUnsolvable).toBeLessThanOrEqual(row.originalUnsolvable);
    rows.push(row);
  }
  timings.sort((left, right) => left - right);
  console.info("Production crowded-board comparison:", JSON.stringify({ rows, timingsMs: { median: timings[Math.floor((timings.length - 1) * .5)], p95: timings[Math.floor((timings.length - 1) * .95)], max: timings.at(-1) } }));
}, 120_000);
