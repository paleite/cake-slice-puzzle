import { expect, it } from "vitest";
import { createNewGame } from "../src/game/game";
import { generateTray } from "../src/game/generator";
import { preparePlacement, resolvePlacement } from "../src/game/placement";
import { randomInteger } from "../src/game/random";
import { matchingCounts } from "../src/game/resolution-request";
import { planResolution } from "../src/game/resolver";
import { generateSurvivableTray } from "../src/game/survivable-generator";
import type { GameState, Plate, BoardSlot } from "../src/game/types";

type Strategy = "random" | "greedy" | "combo";
type Choice = { plate: Plate; slot: BoardSlot; upper: number; priority: number };
const emptyCount = (game: GameState) => game.slots.filter((slot) => slot.plate === null).length;

function resolve(game: GameState, plate: Plate, slot: BoardSlot): GameState {
  const placed = preparePlacement(game, plate.id, slot.id);
  if (placed === null) throw new Error("Invalid simulated placement");
  return resolvePlacement(placed, slot.id, planResolution(placed, slot.id).candidates).state;
}

function choose(game: GameState, strategy: Strategy, seed: number) {
  const empty = game.slots.filter((slot) => slot.plate === null);
  if (strategy === "random") {
    const slot = randomInteger(seed, 0, empty.length - 1);
    const plate = randomInteger(slot.seed, 0, game.tray.length - 1);
    return { state: resolve(game, game.tray[plate.value], empty[slot.value]), seed: plate.seed };
  }
  const options: Choice[] = game.tray.flatMap((plate) => empty.map((slot) => {
    const startState = preparePlacement(game, plate.id, slot.id);
    if (startState === null) throw new Error("Invalid simulated placement");
    const counts = matchingCounts({ startState, targetSlotId: slot.id });
    return {
      plate, slot, upper: counts.possibleClears,
      priority: counts.possibleClears * 1000 + counts.immediate * 100 + counts.matchingTypes * 15 + counts.matching,
    };
  })).sort((left, right) => right.priority - left.priority);
  const pick = randomInteger(seed, 0, options.filter((option) => option.priority === options[0].priority).length - 1);
  const choice = options[pick.value];
  let state = resolve(game, choice.plate, choice.slot);
  if (strategy === "combo") {
    // The origin-connected slice count is an admissible upper bound.
    // Examine every option that can beat the best actual clear count.
    for (const option of options) {
      if (option.upper <= state.cakesCleared - game.cakesCleared) break;
      const candidate = resolve(game, option.plate, option.slot);
      if (candidate.cakesCleared > state.cakesCleared) state = candidate;
    }
  }
  return { state, seed: pick.seed };
}

function simulate(seed: number, strategy: Strategy, filtered: boolean, cap: number) {
  let game = createNewGame(seed);
  let selectionSeed = (seed ^ 0xabcdef) >>> 0;
  const histogram = Array<number>(20).fill(0);
  const stages = Array.from({ length: 5 }, () => Array<number>(20).fill(0));
  const pressure = Array<number>(20).fill(0);
  const replacement = Array<number>(20).fill(0);
  let moves = 0;
  let trays = 1;
  let replacements = 0;
  let fallbacks = 0;
  let pressuredTrays = 0;
  let changed = false;
  while (moves < cap && game.status === "playing") {
    const before = game.cakesCleared;
    const stage = before < 5 ? 0 : before < 10 ? 1 : before < 20 ? 2 : before < 35 ? 3 : 4;
    const crowded = emptyCount(game) <= 3;
    const selection = choose(game, strategy, selectionSeed);
    selectionSeed = selection.seed;
    game = selection.state;
    const count = game.cakesCleared - before;
    histogram[count]++;
    stages[stage][count]++;
    if (crowded) pressure[count]++;
    if (changed) replacement[count]++;
    moves++;
    if (game.status === "playing" && game.tray.length === 0) {
      trays++;
      if (emptyCount(game) <= 3) pressuredTrays++;
      const result = filtered ? generateSurvivableTray(game) : null;
      const generated = result?.generated ?? generateTray(game.randomSeed, game.cakesCleared);
      changed = result !== null && result.status === "certified" && result.attempts > 1;
      replacements += Number(changed);
      fallbacks += Number(result?.status === "fallback");
      game = { ...game, tray: generated.tray, randomSeed: generated.seed };
    }
  }
  return { histogram, stages, pressure, replacement, moves, trays, replacements, fallbacks, pressuredTrays, capped: Number(game.status === "playing") };
}

function aggregate(records: ReturnType<typeof simulate>[]) {
  const sum = (key: "moves" | "trays" | "replacements" | "fallbacks" | "pressuredTrays" | "capped") => records.reduce((total, record) => total + record[key], 0);
  const add = (key: "histogram" | "pressure" | "replacement") => Array.from({ length: 20 }, (_, index) => records.reduce((total, record) => total + record[key][index], 0));
  return {
    games: records.length, moves: sum("moves"), histogram: add("histogram"),
    stages: Array.from({ length: 5 }, (_, stage) => Array.from({ length: 20 }, (_, count) => records.reduce((total, record) => total + record.stages[stage][count], 0))),
    pressure: add("pressure"), replacement: add("replacement"), trays: sum("trays"),
    replacements: sum("replacements"), fallbacks: sum("fallbacks"), pressuredTrays: sum("pressuredTrays"), capped: sum("capped"),
  };
}

it("reports paired combo rarity with and without survivable tray generation", () => {
  const configurations = [
    { strategy: "random", seeds: 79, cap: 150 },
    { strategy: "greedy", seeds: 40, cap: 200 },
    { strategy: "combo", seeds: 36, cap: 200 },
  ] as const;
  const groups = configurations.map(({ strategy, seeds, cap }) => {
    const baseline: ReturnType<typeof simulate>[] = [];
    const filtered: ReturnType<typeof simulate>[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      baseline.push(simulate(seed, strategy, false, cap));
      filtered.push(simulate(seed, strategy, true, cap));
    }
    const result = { strategy, baseline: aggregate(baseline), filtered: aggregate(filtered) };
    expect(result.baseline.histogram.reduce((sum, count) => sum + count, 0)).toBe(result.baseline.moves);
    expect(result.filtered.histogram.reduce((sum, count) => sum + count, 0)).toBe(result.filtered.moves);
    console.info(JSON.stringify(result));
    return result;
  });
  const filteredCounts = Array.from({ length: 20 }, (_, index) => groups.reduce((sum, group) => sum + group.filtered.histogram[index], 0));
  console.info("Pooled filtered counts:", filteredCounts, "raw rarity rewards:", filteredCounts.slice(1).map((count) => count > 0 ? 100 * Math.sqrt(filteredCounts[1] / count) : null));
});
