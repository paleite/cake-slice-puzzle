import { describe, expect, it } from "vitest";

import { isCompletePlate } from "./completion";
import { createEmptySlots } from "./geometry";
import { applyMergeCandidate, applyTransfer, enumerateMergeCandidates, findMergeCandidate, getMatchingComponentSlotIds } from "./transfers";
import type { CakeTypeId, GameState, Plate, SlotId, TransferEvent } from "./types";

function plate(id: string, types: CakeTypeId[]): Plate { return { id, slices: types.map((cakeTypeId) => ({ cakeTypeId })) }; }
function state(plates: Partial<Record<SlotId, Plate>>): GameState {
  return { slots: createEmptySlots().map((slot) => ({ ...slot, plate: plates[slot.id] ?? null })), tray: [], score: 0, cakesCleared: 0, status: "playing", randomSeed: 1 };
}

describe("findMergeCandidate", () => {
  it("collects all matching plates in one connected component", () => {
    const gameState = state({ c1: plate("left", ["mint"]), c2: plate("origin", ["mint", "strawberry"]), c3: plate("right", ["strawberry", "strawberry"]), d2: plate("below", ["strawberry"]) });
    expect(getMatchingComponentSlotIds(gameState, "c2", "strawberry")).toEqual(["c2", "c3", "d2"]);
  });

  it("does not treat a remote donor as an immediate completing transfer", () => {
    const result = findMergeCandidate(state({ b0: plate("left", ["blueberry", "blueberry", "blueberry", "blueberry", "blueberry", "mint"]), b1: plate("origin", ["blueberry", "blueberry", "lemon"]), b2: plate("right", ["blueberry"])}), "b1", new Set());
    expect(result).toMatchObject({ cakeTypeId: "blueberry", targetSlotId: "b1", completesCake: false });
    expect(result?.transfers).toEqual([{ type: "transfer", sourceSlotId: "b0", targetSlotId: "b1", cakeTypeId: "blueberry", sliceCount: 3 }]);
  });

  it("uses the largest open matching group when no destination can complete a cake", () => {
    const result = findMergeCandidate(state({
      b0: plate("left", ["blueberry", "blueberry", "blueberry", "blueberry", "mint", "lemon"]),
      b1: plate("origin", ["blueberry", "blueberry", "lemon"]),
      b2: plate("right", ["blueberry", "mint"]),
    }), "b1", new Set());
    expect(result).toMatchObject({ cakeTypeId: "blueberry", targetSlotId: "b1", completesCake: false });
    expect(result?.transfers).toEqual([{ type: "transfer", sourceSlotId: "b0", targetSlotId: "b1", cakeTypeId: "blueberry", sliceCount: 3 }]);
  });

  it("uses capacity before group size and supports partial contribution", () => {
    const result = findMergeCandidate(state({ b0: plate("full", ["orange", "orange", "orange", "orange", "chocolate", "lemon"]), b1: plate("origin", ["orange", "orange", "mint", "mint", "mint"])}), "b1", new Set());
    expect(result).toMatchObject({ targetSlotId: "b1", cakeTypeId: "orange" });
    expect(result?.transfers[0]).toMatchObject({ sourceSlotId: "b0", sliceCount: 1 });
  });

  it("prioritizes every legal completing destination over larger mixed groups", () => {
    const gameState = state({
      c2: plate("incoming", ["strawberry", "strawberry"]),
      c3: plate("mixed", ["strawberry", "strawberry", "strawberry", "strawberry", "lemon"]),
    });
    const candidate = findMergeCandidate(gameState, "c2", new Set());
    expect(candidate).toMatchObject({ cakeTypeId: "strawberry", targetSlotId: "c2", completesCake: true });
    expect(candidate?.transfers).toEqual([
      { type: "transfer", sourceSlotId: "c3", targetSlotId: "c2", cakeTypeId: "strawberry", sliceCount: 4 },
    ]);
  });

  it("finds a direct strawberry completion for every two-plate flavor/capacity combination where one exists", () => {
    for (let leftMatching = 1; leftMatching <= 5; leftMatching++) {
      for (let rightMatching = 1; rightMatching <= 5; rightMatching++) {
        for (let leftOther = 0; leftOther <= 6 - leftMatching; leftOther++) {
          for (let rightOther = 0; rightOther <= 6 - rightMatching; rightOther++) {
            const gameState = state({
              c2: plate("left", [...Array<CakeTypeId>(leftMatching).fill("strawberry"), ...Array<CakeTypeId>(leftOther).fill("lemon")]),
              c3: plate("right", [...Array<CakeTypeId>(rightMatching).fill("strawberry"), ...Array<CakeTypeId>(rightOther).fill("mint")]),
            });
            const candidate = findMergeCandidate(gameState, "c2", new Set());
            const completionPossible = leftMatching + rightMatching >= 6 && (leftOther === 0 || rightOther === 0);
            expect(candidate?.completesCake === true).toBe(completionPossible);
            expect(candidate !== null || leftMatching + leftOther === 6).toBe(true);
            expect(candidate !== null || rightMatching + rightOther === 6).toBe(true);
            if (candidate === null) { continue; }
            const result = applyMergeCandidate(gameState, candidate);
            expect(result.slots.flatMap((slot) => slot.plate?.slices.map((slice) => slice.cakeTypeId) ?? []).sort())
              .toEqual(gameState.slots.flatMap((slot) => slot.plate?.slices.map((slice) => slice.cakeTypeId) ?? []).sort());
            expect(result.slots.every((slot) => (slot.plate?.slices.length ?? 0) <= 6)).toBe(true);
            const target = result.slots.find((slot) => slot.id === candidate.targetSlotId)?.plate;
            expect(target != null && isCompletePlate(target)).toBe(completionPossible);
            expect(findMergeCandidate(gameState, "c2", new Set())).toEqual(candidate);
          }
        }
      }
    }
  });

  it("enumerates every positive legal donor allocation without duplicates", () => {
    const gameState = state({
      b0: plate("left", ["blueberry", "blueberry", "mint"]),
      b1: plate("target", ["blueberry", "blueberry", "lemon", "lemon"]),
      b2: plate("right", ["blueberry", "blueberry", "chocolate"]),
    });
    const allocations = [...enumerateMergeCandidates(gameState, "b1")]
      .filter((candidate) => candidate.targetSlotId === "b1" && candidate.cakeTypeId === "blueberry")
      .map((candidate) => candidate.transfers.map((event) => `${event.sourceSlotId}:${event.sliceCount}`));
    expect(allocations).toEqual([["b0:2"], ["b0:1", "b2:1"], ["b2:2"], ["b0:1"], ["b2:1"]]);
  });

  it("rejects illegal individual transfers without mutating the input board", () => {
    const gameState = state({
      a0: plate("source", ["strawberry", "strawberry"]),
      a1: plate("adjacent", ["strawberry"]),
      a2: plate("remote", ["strawberry"]),
      b0: plate("full", ["strawberry", "mint", "mint", "mint", "mint", "mint"]),
      b1: plate("diagonal", ["strawberry"]),
      c0: plate("different", ["mint"]),
    });
    const original = structuredClone(gameState);
    const valid: TransferEvent = { type: "transfer", sourceSlotId: "a0", targetSlotId: "a1", cakeTypeId: "strawberry", sliceCount: 1 };
    const illegal: TransferEvent[] = [
      { ...valid, targetSlotId: "a2" },
      { ...valid, targetSlotId: "b1" },
      { ...valid, targetSlotId: "a0" },
      { ...valid, targetSlotId: "b0" },
      { ...valid, sourceSlotId: "b0", targetSlotId: "c0" },
      { ...valid, sourceSlotId: "a2", targetSlotId: "a3" },
      { ...valid, sourceSlotId: "b2", targetSlotId: "b1" },
      { ...valid, sliceCount: 3 },
      { ...valid, sliceCount: 0 },
      { ...valid, sliceCount: -1 },
      { ...valid, sliceCount: 1.5 },
      { ...valid, sliceCount: Number.NaN },
    ];
    for (const transfer of illegal) { expect(() => applyTransfer(gameState, transfer)).toThrow(RangeError); }
    expect(gameState).toEqual(original);
    expect(applyTransfer(gameState, valid).slots.find((slot) => slot.id === "a1")?.plate?.slices).toHaveLength(2);
  });

  it("ignores excluded types and disconnected matching pairs", () => {
    const gameState = state({ a0: plate("left", ["lemon"]), a1: plate("right", ["lemon", "lemon", "lemon"]), c1: plate("origin", ["mint"]) });
    expect(findMergeCandidate(gameState, "c1", new Set())).toBeNull();
    expect(findMergeCandidate(state({ b0: plate("left", ["blueberry", "blueberry"]), b1: plate("origin", ["blueberry"]) }), "b1", new Set(["blueberry"]))).toBeNull();
  });
});
