import { describe, expect, it, vi } from "vitest";

import { finishPlacement, placePlate,preparePlacement } from "../game/game";
import { createEmptySlots } from "../game/geometry";
import { resolvePlacement } from "../game/placement";
import { hasMatchingNeighbor, prioritizePlacements, resolutionKey, type ResolutionRequest } from "../game/resolution-request";
import { planResolution, searchResolution } from "../game/resolver";
import { generateSurvivableTray } from "../game/survivable-generator";
import type { CakeTypeId, GameState, Plate, SlotId } from "../game/types";
import { ResolutionScheduler, type ResolverReply } from "./resolution-scheduler";

function plate(id: string, flavors: CakeTypeId[]): Plate {
  return { id, slices: flavors.map((cakeTypeId) => ({ cakeTypeId })) };
}

function fixture(): GameState {
  const plates: Partial<Record<SlotId, Plate>> = {
    b1: plate("orange-five", ["orange", "orange", "orange", "orange", "orange"]),
    d2: plate("mint-three", ["mint", "mint", "mint"]),
  };
  return {
    slots: createEmptySlots().map((slot) => ({ ...slot, plate: plates[slot.id] ?? null })),
    tray: [plate("orange", ["orange"]), plate("mint", ["mint", "mint"]), plate("duplicate", ["orange"])],
    status: "playing", score: 0, cakesCleared: 0, randomSeed: 42,
  };
}

function request(game: GameState, plateId: string, targetSlotId: SlotId): ResolutionRequest {
  const startState = preparePlacement(game, plateId, targetSlotId);
  if (startState === null) { throw new Error("Invalid fixture"); }
  return { startState, targetSlotId };
}

function drain(scheduler: ResolutionScheduler): void {
  while (scheduler.runSlice(1)) {
    // Deliberately use single-step quanta to exercise all yield boundaries.
  }
}

describe("speculative resolution scheduling", () => {
  it("prioritizes the selected plate, excludes trivial placements and deduplicates equivalent plates", () => {
    const game = fixture();
    const selectedMint = prioritizePlacements(game, "mint");
    const selectedOrange = prioritizePlacements(game, "orange");
    expect(selectedMint).toHaveLength(8);
    expect(selectedMint[0].startState.slots.find((slot) => slot.id === selectedMint[0].targetSlotId)?.plate?.id).toBe("mint");
    expect(selectedOrange[0].startState.slots.find((slot) => slot.id === selectedOrange[0].targetSlotId)?.plate?.id).toBe("orange");
    expect(new Set(selectedMint.map(resolutionKey)).size).toBe(selectedMint.length);
    expect(selectedMint.every(hasMatchingNeighbor)).toBe(true);
    expect(hasMatchingNeighbor(request(game, "orange", "a3"))).toBe(false);
  });

  it("retains completed plans and replays them against current plate identities and score", () => {
    const game = fixture();
    const search = vi.fn(searchResolution);
    const replies: ResolverReply[] = [];
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply), undefined, search);
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "orange" });
    drain(scheduler);
    const count = search.mock.calls.length;
    const current = { ...game, score: 1000, cakesCleared: 10, randomSeed: 123 };
    const actual = request(current, "duplicate", "a1");
    scheduler.dispatch({ type: "resolve", id: 1, request: actual });
    drain(scheduler);
    expect(search).toHaveBeenCalledTimes(count);
    expect(replies).toHaveLength(1);
    expect(replies[0].id).toBe(1);
    expect(finishPlacement(actual.startState, actual.targetSlotId, replies[0].candidates)).toEqual(placePlate(current, "duplicate", "a1"));
  });

  it("pauses the old selection and promotes the actual move, then resumes without restarting", () => {
    const game = fixture();
    const search = vi.fn(searchResolution);
    const replies: ResolverReply[] = [];
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply), undefined, search);
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "orange" });
    scheduler.runSlice(1);
    const first = prioritizePlacements(game, "orange")[0];
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "mint" });
    expect(scheduler.stats.suspendedSearches).toBe(1);
    scheduler.runSlice(1);
    expect(search).toHaveBeenCalledTimes(2);
    scheduler.dispatch({ type: "resolve", id: 9, request: first });
    drain(scheduler);
    expect(search).toHaveBeenCalledTimes(2);
    expect(replies).toEqual([{ type: "resolved", id: 9, candidates: planResolution(first.startState, first.targetSlotId).candidates }]);
  });

  it("cancels delivery without discarding retained work and enforces cache budgets", () => {
    const game = fixture();
    const replies: ResolverReply[] = [];
    const search = vi.fn(searchResolution);
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply), {
      completedPlans: 2, completedWeight: 20, suspendedSearches: 1, suspendedStates: 10,
    }, search);
    const first = request(game, "orange", "a1");
    scheduler.dispatch({ type: "resolve", id: 1, request: first });
    scheduler.runSlice(1);
    scheduler.dispatch({ type: "cancel" });
    expect(scheduler.stats.suspendedSearches).toBe(1);
    expect(scheduler.runSlice(10)).toBe(false);
    expect(replies).toEqual([]);
    scheduler.dispatch({ type: "resolve", id: 2, request: first });
    drain(scheduler);
    expect(search).toHaveBeenCalledTimes(1);
    expect(replies.map((reply) => reply.id)).toEqual([2]);
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "mint" });
    drain(scheduler);
    expect(scheduler.stats.completedPlans).toBeLessThanOrEqual(2);
    expect(scheduler.stats.completedWeight).toBeLessThanOrEqual(20);
    expect(scheduler.stats.suspendedSearches).toBeLessThanOrEqual(1);
    expect(scheduler.stats.suspendedStates).toBeLessThanOrEqual(10);
  });

  it("does not truncate the requested search when it exceeds the retention budget", () => {
    const game = fixture();
    const actual = request(game, "orange", "a1");
    const replies: ResolverReply[] = [];
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply), {
      completedPlans: 0, completedWeight: 0, suspendedSearches: 0, suspendedStates: 0,
    });
    scheduler.dispatch({ type: "resolve", id: 1, request: actual });
    drain(scheduler);
    expect(replies).toEqual([{ type: "resolved", id: 1, candidates: planResolution(actual.startState, actual.targetSlotId).candidates }]);
    expect(scheduler.stats.completedPlans).toBe(0);
  });
});

describe("speculative tray refill", () => {
  it("prepares the last plate's refill, including trivial crowded moves, and reuses it only for the same seed and progress", () => {
    const game = fixture();
    game.tray = [plate("last", ["mint", "mint"])];
    game.slots = game.slots.map((slot) => ["a0", "a1", "a2", "a3"].includes(slot.id) ? slot
      : { ...slot, plate: plate(slot.id, ["chocolate", "chocolate", "chocolate", "orange", "orange", "orange"]) });
    const search = vi.fn(searchResolution);
    const replies: ResolverReply[] = [];
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply), undefined, search);
    const actual = request(game, "last", "a0");
    expect(hasMatchingNeighbor(actual)).toBe(false);
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "last" });
    drain(scheduler);
    expect(scheduler.stats.completedRefills).toBe(4);
    expect(scheduler.stats.refillSearches).toBe(4);
    const count = search.mock.calls.length;
    scheduler.dispatch({ type: "resolve", id: 1, request: actual });
    drain(scheduler);
    const state = resolvePlacement(actual.startState, actual.targetSlotId, []).state;
    expect(replies[0]).toEqual({ type: "resolved", id: 1, candidates: [], refill: generateSurvivableTray(state).generated });
    expect(scheduler.stats.refillCacheHits).toBe(1);
    expect(scheduler.stats.refillSearches).toBe(4);
    expect(search).toHaveBeenCalledTimes(count);
    const changed = { ...actual, startState: { ...actual.startState, randomSeed: 77, cakesCleared: 35 } };
    scheduler.dispatch({ type: "resolve", id: 2, request: changed });
    drain(scheduler);
    expect(replies[1].refill).toEqual(generateSurvivableTray(resolvePlacement(changed.startState, changed.targetSlotId, []).state).generated);
    expect(search).toHaveBeenCalledTimes(count);
    expect(scheduler.stats.completedRefills).toBe(5);
    expect(scheduler.stats.refillSearches).toBe(5);
  });

  it("promotes an in-progress speculative refill and delivers exactly the cold result", () => {
    const game = fixture();
    game.tray = [plate("last", ["mint", "mint"])];
    game.slots = game.slots.map((slot) => ["a0", "a1", "a2", "a3"].includes(slot.id) ? slot
      : { ...slot, plate: plate(slot.id, ["chocolate", "chocolate", "chocolate", "orange", "orange", "orange"]) });
    const actual = request(game, "last", "a0");
    const replies: ResolverReply[] = [];
    const scheduler = new ResolutionScheduler((reply) => replies.push(reply));
    scheduler.dispatch({ type: "schedule", game, selectedPlateId: "last" });
    scheduler.runSlice(3);
    expect(scheduler.stats.completedPlans).toBe(1);
    expect(scheduler.stats.completedRefills).toBe(0);
    expect(scheduler.stats.refillSearches).toBe(1);
    expect(replies).toEqual([]);
    scheduler.dispatch({ type: "resolve", id: 2, request: actual });
    drain(scheduler);
    expect(replies).toHaveLength(1);
    expect(replies[0].id).toBe(2);
    expect(scheduler.stats.refillSearches).toBe(1);
    expect(finishPlacement(actual.startState, actual.targetSlotId, replies[0].candidates, replies[0].refill)).toEqual(placePlate(game, "last", "a0"));
  });
});

it("does not refill a game-ending last placement or leak an interrupted refill to another request", () => {
  const game = fixture();
  game.tray = [plate("last", ["mint", "mint"])];
  game.slots = game.slots.map((slot) => slot.id === "a0" ? slot
    : { ...slot, plate: plate(slot.id, ["chocolate", "chocolate", "chocolate", "orange", "orange", "orange"]) });
  const actual = request(game, "last", "a0");
  const replies: ResolverReply[] = [];
  const scheduler = new ResolutionScheduler((reply) => replies.push(reply));
  scheduler.dispatch({ type: "resolve", id: 1, request: actual });
  drain(scheduler);
  expect(replies).toEqual([{ type: "resolved", id: 1, candidates: [] }]);
  expect(finishPlacement(actual.startState, actual.targetSlotId, []).state.status).toBe("game-over");
  const open = fixture();
  open.tray = [plate("last", ["mint", "mint"])];
  const final = request(open, "last", "a0");
  scheduler.dispatch({ type: "resolve", id: 2, request: final });
  scheduler.runSlice(2);
  const nonFinal = { ...final, startState: { ...final.startState, tray: [plate("remaining", ["mint", "mint"])] } };
  scheduler.dispatch({ type: "resolve", id: 3, request: nonFinal });
  drain(scheduler);
  expect(replies[1]).toEqual({ type: "resolved", id: 3, candidates: [] });
});


it("does not retain completion markers for actual moves and keeps metrics opt-in", () => {
  const actual = request(fixture(), "orange", "a1");
  const scheduler = new ResolutionScheduler(() => {}, { completedPlans: 0, completedWeight: 0, suspendedSearches: 0, suspendedStates: 0 });
  for (let id = 1; id <= 25; id++) {
    scheduler.dispatch({ type: "resolve", id, request: actual });
    drain(scheduler);
    expect(scheduler.stats.finishedSpeculation).toBe(0);
  }
  expect(scheduler.takeMetrics()).toBeNull();
  scheduler.setMetricsEnabled(true);
  scheduler.dispatch({ type: "resolve", id: 26, request: actual });
  drain(scheduler);
  const metrics = scheduler.takeMetrics();
  const exact = planResolution(actual.startState, actual.targetSlotId);
  expect(metrics).toMatchObject({ completedSearches: 1, visitedStates: exact.visitedStates, expandedStates: exact.expandedStates });
  expect(metrics?.planIterations).toBeGreaterThan(0);
  expect(scheduler.takeMetrics()).toMatchObject({ planIterations: 0, completedSearches: 0 });
  scheduler.setMetricsEnabled(false);
  expect(scheduler.takeMetrics()).toBeNull();
});
