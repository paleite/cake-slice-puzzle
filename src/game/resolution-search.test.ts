import { describe, expect, it } from "vitest";
import { GAME_CONFIG } from "./config";
import { isCompletePlate } from "./completion";
import { createEmptySlots } from "./geometry";
import { createNewGame, placePlate } from "./game";
import { planResolution, resolveBoard } from "./resolver";
import { CAKE_TYPES, type CakeTypeId, type GameState, type Plate, type SlotId } from "./types";
import { randomInteger } from "./random";

function plate(id: string, flavors: readonly CakeTypeId[]): Plate {
  return { id, slices: flavors.map((cakeTypeId) => ({ cakeTypeId })) };
}

function state(plates: Partial<Record<SlotId, Plate>>): GameState {
  return { slots: createEmptySlots().map((slot) => ({ ...slot, plate: plates[slot.id] ?? null })), tray: [], score: 0, cakesCleared: 0, status: "playing", randomSeed: 1 };
}

function key(game: GameState): string {
  return JSON.stringify(game.slots.map((slot) => slot.plate?.slices.map((slice) => slice.cakeTypeId).sort() ?? []));
}

function objective(game: GameState): readonly [number, number, number] {
  const concentration = game.slots.reduce((sum, slot) => sum + CAKE_TYPES.reduce((total, flavor) => {
    const count = slot.plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0;
    return total + count ** 2;
  }, 0), 0);
  return [game.cakesCleared, game.slots.filter((slot) => slot.plate === null).length, concentration];
}

function compare(left: readonly number[], right: readonly number[]): number {
  for (const [index, value] of left.entries()) {
    if (value !== right[index]) return value - right[index];
  }
  return 0;
}

function clear(game: GameState): GameState {
  const completed = game.slots.filter((slot) => slot.plate !== null && isCompletePlate(slot.plate));
  return { ...game, cakesCleared: game.cakesCleared + completed.length,
    slots: game.slots.map((slot) => completed.includes(slot) ? { ...slot, plate: null } : slot) };
}

// Independent oracle: use coordinates, flavor counts and brute-force
// adjacent donor allocations. No production candidate or transfer functions.
function adjacent(left: GameState["slots"][number], right: GameState["slots"][number]): boolean {
  return Math.abs(left.row - right.row) + Math.abs(left.column - right.column) === 1;
}

function flavorCount(slot: GameState["slots"][number], flavor: CakeTypeId): number {
  return slot.plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0;
}

function* referenceSuccessors(game: GameState, origin: SlotId): Generator<GameState> {
  const originSlot = game.slots.find((slot) => slot.id === origin);
  if (originSlot === undefined) return;
  for (const flavor of CAKE_TYPES) {
    if (flavorCount(originSlot, flavor) === 0) continue;
    const component = [originSlot];
    for (const member of component) {
      for (const neighbor of game.slots) {
        if (!component.includes(neighbor) && adjacent(member, neighbor) && flavorCount(neighbor, flavor) > 0) component.push(neighbor);
      }
    }
    for (const target of component) {
      if (target.plate === null) continue;
      const donors = component.filter((source) => adjacent(source, target));
      const total = Math.min(6 - target.plate.slices.length, donors.reduce((sum, source) => sum + flavorCount(source, flavor), 0));
      if (total <= 0) continue;
      function* allocate(index: number, quantities: number[]): Generator<GameState> {
        if (index < donors.length) {
          for (let quantity = 0; quantity <= flavorCount(donors[index], flavor); quantity++) {
            yield* allocate(index + 1, [...quantities, quantity]);
          }
          return;
        }
        if (quantities.reduce((sum, quantity) => sum + quantity, 0) !== total) return;
        yield { ...game, slots: game.slots.map((slot) => {
          if (slot.plate === null) return slot;
          if (slot === target) return { ...slot, plate: { ...slot.plate, slices: [...slot.plate.slices, ...Array.from({ length: total }, () => ({ cakeTypeId: flavor }))] } };
          let remaining = quantities[donors.indexOf(slot)] ?? 0;
          const slices = slot.plate.slices.filter((slice) => {
            if (remaining > 0 && slice.cakeTypeId === flavor) { remaining--; return false; }
            return true;
          });
          return { ...slot, plate: slices.length === 0 ? null : { ...slot.plate, slices } };
        }) };
      }
      yield* allocate(0, []);
    }
  }
}

/** Unpruned reference traversal, independent of production legality,
 * candidate enumeration, state transitions, ranking and bounds. */
function referenceSearch(initial: GameState, origin: SlotId) {
  const root = clear(initial);
  const pending = [{ game: root, depth: 0 }];
  const visited = new Set([key(root)]);
  let best = objective(root);
  let bestDepth = 0;
  for (let index = 0; index < pending.length; index++) {
    const { game, depth } = pending[index];
    const score = objective(game);
    if (compare(score, best) > 0) {
      best = score;
      bestDepth = depth;
    }
    for (const successor of referenceSuccessors(game, origin)) {
      const next = clear(successor);
      const nextKey = key(next);
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      pending.push({ game: next, depth: depth + 1 });
    }
  }
  return { best, bestDepth, visited: visited.size };
}

describe("optimal resolution search", () => {
  it("matches an unpruned oracle on 1000 three-plate states, including cyclic and multi-flavor states", () => {
    const compositions: CakeTypeId[][] = [];
    for (let orange = 0; orange <= 6; orange++) {
      for (let mint = 0; mint <= 6 - orange; mint++) {
        if (orange + mint === 0) continue;
        compositions.push([...Array<CakeTypeId>(orange).fill("orange"), ...Array<CakeTypeId>(mint).fill("mint")]);
      }
    }
    let seed = 123456;
    let prunedStates = 0;
    for (let sample = 0; sample < 1000; sample++) {
      const plates = ["b0", "b1", "b2"] as const;
      const entries = plates.map((id) => {
        const choice = randomInteger(seed, 0, compositions.length - 1);
        seed = choice.seed;
        return [id, plate(id, compositions[choice.value])] as const;
      });
      const initial = state(Object.fromEntries(entries));
      const reference = referenceSearch(initial, "b1");
      const plan = planResolution(initial, "b1");
      const result = resolveBoard(initial, "b1");
      expect(objective(result.state)).toEqual(reference.best);
      expect(plan.candidates).toHaveLength(reference.bestDepth);
      expect(plan.visitedStates).toBeLessThanOrEqual(reference.visited);
      prunedStates += reference.visited - plan.visitedStates;
      expect(planResolution(initial, "b1")).toEqual(plan);
    }
    expect(prunedStates).toBeGreaterThan(0);
  }, 30_000);

  it("conserves each flavor across each transfer and clear in seeded games", () => {
    let moves = 0;
    let explored = 0;
    let maximumVisited = 0;
    let maximumDuration = 0;
    let totalDuration = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let game = createNewGame(seed);
      let selectionSeed = seed;
      for (let move = 0; move < 150 && game.status === "playing"; move++) {
        const empty = game.slots.filter((slot) => slot.plate === null);
        const slotChoice = randomInteger(selectionSeed, 0, empty.length - 1);
        const trayChoice = randomInteger(slotChoice.seed, 0, game.tray.length - 1);
        selectionSeed = trayChoice.seed;
        const target = empty[slotChoice.value];
        const result = placePlate(game, game.tray[trayChoice.value].id, target.id);
        const started = performance.now();
        const plan = planResolution(result.startState, target.id);
        const duration = performance.now() - started;
        maximumDuration = Math.max(maximumDuration, duration);
        totalDuration += duration;
        explored += plan.visitedStates;
        maximumVisited = Math.max(maximumVisited, plan.visitedStates);
        moves++;
        let before = result.startState;
        const visited = new Set([key(before)]);
        for (const step of result.steps) {
          const transferred = new Map<SlotId, number>();
          for (const event of step.events) {
            if (event.type !== "transfer") continue;
            const source = before.slots.find((slot) => slot.id === event.sourceSlotId);
            const target = before.slots.find((slot) => slot.id === event.targetSlotId);
            if (source === undefined || target === undefined || target.plate === null) throw new Error("Missing transfer endpoint");
            expect(adjacent(source, target)).toBe(true);
            expect(flavorCount(source, event.cakeTypeId)).toBeGreaterThanOrEqual(event.sliceCount);
            expect(flavorCount(target, event.cakeTypeId)).toBeGreaterThan(0);
            const received = (transferred.get(target.id) ?? 0) + event.sliceCount;
            transferred.set(target.id, received);
            expect(target.plate.slices.length + received).toBeLessThanOrEqual(6);
          }
          for (const flavor of CAKE_TYPES) {
            const count = (value: GameState) => value.slots.reduce((total, slot) =>
              total + (slot.plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0), 0);
            const cleared = step.events.filter((event) => event.type === "clear" && event.cakeTypeId === flavor).length;
            expect(count(step.state)).toBe(count(before) - cleared * GAME_CONFIG.plateCapacity);
          }
          expect(step.state.slots.every((slot) => (slot.plate?.slices.length ?? 0) <= GAME_CONFIG.plateCapacity)).toBe(true);
          const stepKey = key(step.state);
          expect(visited.has(stepKey)).toBe(false);
          visited.add(stepKey);
          before = step.state;
        }
        expect(result.state.slots.every((slot) => slot.plate === null || !isCompletePlate(slot.plate))).toBe(true);
        game = result.state;
      }
    }
    expect(moves).toBeGreaterThan(3000);
    console.info("Resolution benchmark (Node, seeded random play):", { moves, visitedStates: explored, maximumVisited, averageMilliseconds: totalDuration / moves, maximumMilliseconds: maximumDuration });
  }, 60_000);

  it("certifies the optimum on a dense matching board without exploring every donor combination", () => {
    const connected = ["a1", "b0", "b1", "b2", "c1"] as const;
    const initial = state(Object.fromEntries(connected.map((id) => [id, plate(id, id === "b1" ? ["orange", "orange"] : ["orange"])])));
    const plan = planResolution(initial, "b1");
    const result = resolveBoard(initial, "b1");
    expect(result.state.cakesCleared).toBe(1);
    expect(result.state.slots.every((slot) => slot.plate === null)).toBe(true);
    expect(plan.visitedStates).toBe(2);
  }, 60_000);
});
