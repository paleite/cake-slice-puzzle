import { describe, expect, it, vi } from "vitest";
import { preparePlacement, finishPlacement, placePlate } from "../game/game";
import { createEmptySlots } from "../game/geometry";
import { prioritizePlacements, resolutionKey, hasMatchingNeighbor, type ResolutionRequest } from "../game/resolution-request";
import { planResolution, searchResolution } from "../game/resolver";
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
  if (startState === null) throw new Error("Invalid fixture");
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
