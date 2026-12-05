import { describe, expect, it } from "vitest";

import { isCompletePlate } from "./completion";
import { GAME_CONFIG } from "./config";
import { createNewGame, finishPlacement, preparePlacement } from "./game";
import { createEmptySlots } from "./geometry";
import { randomInteger } from "./random";
import { planResolution, replayResolution, resolveBoard } from "./resolver";
import { CAKE_TYPES, type CakeTypeId, type GameState, type Plate, type SlotId } from "./types";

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
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) { return left[index] - right[index]; }
  }
  return 0;
}

// Independent oracle: coordinate adjacency, an ordinary flat count matrix
// (not production's bit-packed board), and unpruned Cartesian allocations.
function adjacent(left: GameState["slots"][number], right: GameState["slots"][number]): boolean {
  return Math.abs(left.row - right.row) + Math.abs(left.column - right.column) === 1;
}

function flavorCount(slot: GameState["slots"][number], flavor: CakeTypeId): number {
  return slot.plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0;
}

type ReferenceNode = { board: number[]; clears: number; cost: number[]; key: string };

function referenceSearch(initial: GameState, origin: SlotId) {
  const occupied = initial.slots.filter((slot) => slot.plate !== null);
  // No transfer can introduce a new flavor. Keep only the flavors present
  // initially, including non-origin flavors that consume capacity.
  const presentFlavors = CAKE_TYPES.filter((flavor) => occupied.some((slot) => flavorCount(slot, flavor) > 0));
  const flavorCountPerSlot = presentFlavors.length;
  const originIndex = occupied.findIndex((slot) => slot.id === origin);
  const neighbors = occupied.map((slot) => occupied.flatMap((other, index) => adjacent(slot, other) ? [index] : []));
  const root = occupied.flatMap((slot) => presentFlavors.map((flavor) => flavorCount(slot, flavor)));
  const boardKey = (board: readonly number[]) => String.fromCharCode(...board);
  let initialClears = initial.cakesCleared;
  for (let index = 0; index < root.length; index++) {
    if (root[index] === 6) {
      root[index] = 0;
      initialClears++;
    }
  }

  function measure(board: readonly number[], clears: number): number[] {
    let empty = initial.slots.length - occupied.length;
    let concentration = 0;
    for (let slot = 0; slot < occupied.length; slot++) {
      let total = 0;
      for (let flavor = 0; flavor < flavorCountPerSlot; flavor++) {
        const quantity = board[slot * flavorCountPerSlot + flavor];
        total += quantity;
        concentration += quantity * quantity;
      }
      if (total === 0) { empty++; }
    }
    return [clears, empty, concentration];
  }

  const initialCost = [0, 0, 0, 0, 0];
  const rootKey = boardKey(root);
  const visited = new Map([[rootKey, initialCost]]);
  let frontier: ReferenceNode[] = [{ board: root, clears: initialClears, cost: initialCost, key: rootKey }];
  let best = measure(root, initialClears);
  let bestCost = initialCost;

  while (frontier.length > 0) {
    const nextFrontier: ReferenceNode[] = [];
    for (const { board, clears, cost, key: currentKey } of frontier) {
      if (visited.get(currentKey) !== cost) { continue; }
      const score = measure(board, clears);
      if (compare(score, best) > 0 || (compare(score, best) === 0 && compare(cost, bestCost) < 0)) {
        best = score;
        bestCost = cost;
      }
      if (originIndex < 0) { continue; }
      const totals = occupied.map((_, slot) => {
        let total = 0;
        for (let flavor = 0; flavor < flavorCountPerSlot; flavor++) { total += board[slot * flavorCountPerSlot + flavor]; }
        return total;
      });
      for (let flavor = 0; flavor < flavorCountPerSlot; flavor++) {
        const count = (slot: number) => board[slot * flavorCountPerSlot + flavor];
        if (count(originIndex) === 0) { continue; }
        const component = [originIndex];
        for (const member of component) {
          for (const neighbor of neighbors[member]) {
            if (!component.includes(neighbor) && count(neighbor) > 0) { component.push(neighbor); }
          }
        }
        for (const target of component) {
          const capacity = 6 - totals[target];
          if (capacity === 0) { continue; }
          const matching = count(target);
          const pure = matching === totals[target];
          const donors = neighbors[target].filter((source) => component.includes(source));
          if (donors.length === 0) { continue; }
          const next = board.slice();
          const targetOffset = target * flavorCountPerSlot + flavor;
          // Enumerate the Cartesian product of donor quantities, rejecting
          // only allocations that exceed capacity. No outcome bounds.
          function allocate(index: number, quantity: number, uphill: number): void {
            if (index < donors.length) {
              const donor = donors[index];
              const offset = donor * flavorCountPerSlot + flavor;
              const available = board[offset];
              for (let moved = 0; moved <= Math.min(available, capacity - quantity); moved++) {
                next[offset] = available - moved;
                allocate(index + 1, quantity + moved, uphill + (available > matching ? moved : 0));
              }
              next[offset] = available;
              return;
            }
            if (quantity === 0) { return; }
            const completed = pure && matching + quantity === 6;
            next[targetOffset] = completed ? 0 : matching + quantity;
            const nextKey = boardKey(next);
            const previous = visited.get(nextKey);
            // A strictly earlier arrival dominates regardless of later
            // cost dimensions. Skip cost allocation on known cycles.
            if (previous === undefined || previous[0] >= cost[0] + 1) {
              const nextCost = [cost[0] + 1, cost[1] + quantity, cost[2] + (pure ? 0 : quantity),
                cost[3] + uphill, cost[4] + (target === originIndex ? quantity : 0)];
              if (previous === undefined || compare(previous, nextCost) > 0) {
                visited.set(nextKey, nextCost);
                nextFrontier.push({ board: next.slice(), clears: clears + Number(completed), cost: nextCost, key: nextKey });
              }
            }
            next[targetOffset] = matching;
          }
          allocate(0, 0, 0);
        }
      }
    }
    frontier = nextFrontier;
  }
  return { best, bestCost, visited: visited.size };
}

// Measure the actual replay, not production search metadata.
function replayCost(initial: GameState, result: ReturnType<typeof resolveBoard>, origin: SlotId): number[] {
  const cost = [0, 0, 0, 0, 0];
  let before = initial;
  for (const step of result.steps) {
    const transfers = step.events.filter((event) => event.type === "transfer");
    if (transfers.length > 0) { cost[0]++; }
    for (const event of transfers) {
      const source = before.slots.find((slot) => slot.id === event.sourceSlotId);
      const target = before.slots.find((slot) => slot.id === event.targetSlotId);
      if (source === undefined || target === undefined || target.plate === null) { throw new Error("Missing transfer endpoint"); }
      const matching = flavorCount(target, event.cakeTypeId);
      cost[1] += event.sliceCount;
      if (matching !== target.plate.slices.length) { cost[2] += event.sliceCount; }
      if (flavorCount(source, event.cakeTypeId) > matching) { cost[3] += event.sliceCount; }
      if (target.id === origin) { cost[4] += event.sliceCount; }
    }
    before = step.state;
  }
  return cost;
}


describe("optimal resolution search", () => {
  it("matches an unpruned oracle on 1000 three-plate states, including mixed flavors and partial transfers", () => {
    const compositions: CakeTypeId[][] = [];
    for (let orange = 0; orange <= 6; orange++) {
      for (let mint = 0; mint <= 6 - orange; mint++) {
        if (orange + mint === 0) { continue; }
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
      const result = replayResolution(initial, "b1", plan.candidates);
      expect(objective(result.state)).toEqual(reference.best);
      expect(replayCost(initial, result, "b1")).toEqual(reference.bestCost);
      expect(plan.visitedStates).toBeLessThanOrEqual(reference.visited);
      prunedStates += reference.visited - plan.visitedStates;
      expect(planResolution(initial, "b1")).toEqual(plan);
    }
    expect(prunedStates).toBeGreaterThan(0);
  }, 30_000);

  it("clears both cakes in the original mint T-junction", () => {
    const initial = state({
      c0: plate("top", ["mint", "mint", "mint"]),
      d0: plate("origin", ["mint", "mint"]),
      d1: plate("right", ["mint", "mint", "mint"]),
      e0: plate("bottom", ["mint", "mint", "mint", "mint"]),
    });
    const result = resolveBoard(initial, "d0");
    expect(result.state.cakesCleared).toBe(2);
    expect(result.state.score).toBe(500);
    expect(result.state.slots.every((slot) => slot.plate === null)).toBe(true);
    expect(replayCost(initial, result, "d0")).toEqual(referenceSearch(initial, "d0").bestCost);
  });

  it("prepares a limited-capacity relay without losing origin connectivity", () => {
    const initial = state({
      e0: plate("donor", ["blueberry", "blueberry", "blueberry", "blueberry", "lemon", "lemon"]),
      d0: plate("relay", ["blueberry", "mint", "mint", "mint"]),
      d1: plate("origin", ["blueberry", "blueberry"]),
    });
    const result = resolveBoard(initial, "d1");
    expect(result.state.cakesCleared).toBe(1);
    const reference = referenceSearch(initial, "d1");
    expect(objective(result.state)).toEqual(reference.best);
    expect(replayCost(initial, result, "d1")).toEqual(reference.bestCost);
  });

  it("keeps cross-flavor activation excluded after freeing capacity", () => {
    const initial = state({
      b0: plate("origin", ["strawberry", "strawberry"]),
      b1: plate("mixed", ["strawberry", "mint", "mint", "mint", "mint", "mint"]),
      b2: plate("neighbor", ["lemon", "mint", "mint", "mint", "mint", "mint"]),
    });
    const result = resolveBoard(initial, "b0");
    expect(result.state.cakesCleared).toBe(0);
    expect(result.events.every((event) => event.cakeTypeId === "strawberry")).toBe(true);
  });

  it("minimizes individual hops before applying outward preference", () => {
    const initial = state({ b0: plate("origin", ["mint", "mint", "mint", "mint", "mint"]), b1: plate("neighbor", ["mint"]) });
    const result = resolveBoard(initial, "b0");
    expect(result.state.cakesCleared).toBe(1);
    expect(result.events[0]).toMatchObject({ type: "transfer", sourceSlotId: "b1", targetSlotId: "b0", sliceCount: 1 });
  });

  it("prefers outward consolidation when board quality and other costs tie", () => {
    const initial = state({ b0: plate("origin", ["mint", "mint"]), b1: plate("neighbor", ["mint", "mint"]) });
    const result = resolveBoard(initial, "b0");
    expect(result.events[0]).toMatchObject({ type: "transfer", sourceSlotId: "b0", targetSlotId: "b1", sliceCount: 2 });
  });

  it("matches the exhaustive batch oracle on branching and cyclic layouts", () => {
    const layouts: readonly (readonly SlotId[])[] = [
      ["b1", "a1", "b0", "b2"],
      ["b1", "a1", "b0", "b2", "c1"],
      ["b1", "b2", "c1", "c2"],
    ];
    let seed = 8917;
    for (const layout of layouts) {
      for (let sample = 0; sample < 40; sample++) {
        const entries = layout.map((id) => {
          const quantity = randomInteger(seed, 1, 4);
          seed = quantity.seed;
          const flavors = Array.from({ length: quantity.value }, () => {
            const choice = randomInteger(seed, 0, 1);
            seed = choice.seed;
            return choice.value === 0 ? "mint" as const : "orange" as const;
          });
          return [id, plate(id, flavors)] as const;
        });
        const initial = state(Object.fromEntries(entries));
        const reference = referenceSearch(initial, "b1");
        const result = resolveBoard(initial, "b1");
        expect(objective(result.state)).toEqual(reference.best);
        expect(replayCost(initial, result, "b1")).toEqual(reference.bestCost);
      }
    }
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
        const placed = preparePlacement(game, game.tray[trayChoice.value].id, target.id);
        if (placed === null) { throw new Error("Invalid seeded placement"); }
        const started = performance.now();
        const plan = planResolution(placed, target.id);
        const duration = performance.now() - started;
        const result = finishPlacement(placed, target.id, plan.candidates);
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
            if (event.type !== "transfer") { continue; }
            const source = before.slots.find((slot) => slot.id === event.sourceSlotId);
            const transferTarget = before.slots.find((slot) => slot.id === event.targetSlotId);
            if (source === undefined || transferTarget === undefined || transferTarget.plate === null) { throw new Error("Missing transfer endpoint"); }
            expect(adjacent(source, transferTarget)).toBe(true);
            expect(flavorCount(source, event.cakeTypeId)).toBeGreaterThanOrEqual(event.sliceCount);
            expect(flavorCount(transferTarget, event.cakeTypeId)).toBeGreaterThan(0);
            const received = (transferred.get(transferTarget.id) ?? 0) + event.sliceCount;
            transferred.set(transferTarget.id, received);
            expect(transferTarget.plate.slices.length + received).toBeLessThanOrEqual(6);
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
    expect(plan.candidates).toHaveLength(1);
    expect(plan.visitedStates).toBeLessThan(referenceSearch(initial, "b1").visited);
  }, 60_000);
});
