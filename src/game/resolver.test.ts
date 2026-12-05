import { describe, expect, it } from "vitest";

import { placePlate } from "./game";
import { createEmptySlots } from "./geometry";
import { replayResolution, resolveBoard } from "./resolver";
import type { CakeTypeId, GameState, Plate, SlotId } from "./types";

function plate(id: string, cakeTypeIds: CakeTypeId[]): Plate {
  return { id, slices: cakeTypeIds.map((cakeTypeId) => ({ cakeTypeId })) };
}

function state(plates: Partial<Record<SlotId, Plate>>): GameState {
  return {
    slots: createEmptySlots().map((slot) => ({ ...slot, plate: plates[slot.id] ?? null })),
    tray: [], score: 0, cakesCleared: 0, status: "playing", randomSeed: 1,
  };
}

function cakeTypesAt(gameState: GameState, slotId: SlotId): CakeTypeId[] {
  return gameState.slots.find((slot) => slot.id === slotId)?.plate?.slices.map((slice) => slice.cakeTypeId) ?? [];
}

describe("resolveBoard matching propagation", () => {
  it.each([
    {
      name: "two adjacent groups consolidate into the larger matching group", originSlotId: "b1",
      plates: { b1: plate("origin", ["strawberry"]), b2: plate("right", ["strawberry", "strawberry", "strawberry"]) },
      expected: { b1: [], b2: ["strawberry", "strawberry", "strawberry", "strawberry"] }, expectedCakeClears: 0,
    },
    {
      name: "full larger group transfers into the only neighbor with capacity", originSlotId: "b2",
      plates: { b1: plate("full", ["blueberry", "blueberry", "blueberry", "blueberry", "blueberry", "mint"]), b2: plate("origin", ["blueberry", "blueberry"]) },
      expected: { b1: ["blueberry", "mint"], b2: [] }, expectedCakeClears: 1,
    },
    {
      name: "matching slices propagate through a three-plate chain", originSlotId: "b1",
      plates: { b0: plate("left", ["strawberry", "strawberry", "strawberry"]), b1: plate("origin", ["strawberry"]), b2: plate("right", ["strawberry"]) },
      expected: { b0: [], b1: ["strawberry", "strawberry", "strawberry", "strawberry", "strawberry"], b2: [] }, expectedCakeClears: 0,
    },
    {
      name: "bridge placement consolidates both matching flavors and frees every possible slot", originSlotId: "c2",
      plates: { c1: plate("left-green", ["mint"]), c2: plate("origin", ["mint", "strawberry"]), c3: plate("right-red", ["strawberry", "strawberry"]), d2: plate("below-red", ["strawberry"]) },
      expected: { c1: [], c2: ["mint", "mint", "strawberry", "strawberry", "strawberry", "strawberry"], c3: [], d2: [] }, expectedCakeClears: 0,
    },
    {
      name: "different cake types propagate independently through different neighbors", originSlotId: "b1",
      plates: { b0: plate("left", ["orange", "orange", "orange"]), b1: plate("origin", ["orange", "lemon"]), b2: plate("right", ["lemon", "lemon", "lemon"]) },
      expected: { b0: ["orange", "orange", "orange", "orange"], b1: [], b2: ["lemon", "lemon", "lemon", "lemon"] }, expectedCakeClears: 0,
    },
  ] satisfies { name: string; originSlotId: SlotId; plates: Partial<Record<SlotId, Plate>>; expected: Partial<Record<SlotId, CakeTypeId[]>>; expectedCakeClears: number }[])("$name", ({ originSlotId, plates, expected, expectedCakeClears }) => {
    const result = resolveBoard(state(plates), originSlotId);
    // Check every fixture entry and require the expected slot to actually exist.
    const expectedPlates: Partial<Record<SlotId, CakeTypeId[]>> = expected;
    for (const [slotId, expectedFlavors] of Object.entries(expectedPlates)) {
      if (expectedFlavors === undefined) { throw new Error("Missing expected flavors"); }
      expect(result.state.slots.some(slot => slot.id === slotId)).toBe(true);
      expect(cakeTypesAt(result.state, slotId as SlotId).sort()).toEqual([...expectedFlavors].sort());
    }
    expect(result.state.cakesCleared).toBe(expectedCakeClears);
    expect(result.state.status).toBe("playing");
  });

  it("clears the smaller pure strawberry target in the undo screenshot sequence", () => {
    const initial = {
      ...state({
        a3: plate("upper", ["strawberry", "strawberry"]),
        c3: plate("mixed", ["strawberry", "strawberry", "strawberry", "strawberry", "lemon"]),
        d3: plate("mint", ["mint", "mint", "mint"]),
        d2: plate("blue", ["blueberry"]),
      }),
      score: 1100,
      cakesCleared: 11,
      tray: [
        plate("two-strawberries", ["strawberry", "strawberry"]),
        plate("mixed-incoming", ["blueberry", "strawberry", "strawberry", "strawberry"]),
        plate("spare", ["lemon"]),
      ],
    };
    const first = placePlate(initial, "two-strawberries", "c2");
    expect(first.events).toEqual([
      { type: "transfer", sourceSlotId: "c3", targetSlotId: "c2", cakeTypeId: "strawberry", sliceCount: 4 },
      { type: "clear", slotId: "c2", cakeTypeId: "strawberry", score: 100 },
    ]);
    expect(first.state.score).toBe(1200);
    expect(cakeTypesAt(first.state, "c2")).toEqual([]);
    expect(cakeTypesAt(first.state, "c3")).toEqual(["lemon"]);
    const second = placePlate(first.state, "mixed-incoming", "b3");
    expect(second.state.score).toBe(1200);
    expect(cakeTypesAt(second.state, "a3")).toEqual([]);
    expect(cakeTypesAt(second.state, "b3")).toEqual(["blueberry", "strawberry", "strawberry", "strawberry", "strawberry", "strawberry"]);
    expect(cakeTypesAt(second.state, "c3")).toEqual(["lemon"]);
  });

  it("can recover the previously blocked screenshot state when another placement connects the pure target", () => {
    const initial = state({
      a3: plate("upper", ["strawberry", "strawberry"]),
      b3: plate("incoming", ["blueberry", "strawberry", "strawberry", "strawberry"]),
      c3: plate("blocked", ["lemon", "strawberry", "strawberry", "strawberry", "strawberry", "strawberry"]),
      c2: plate("pure", ["strawberry"]),
    });
    const result = resolveBoard(initial, "b3");
    expect(result.events.some((event) => event.type === "clear" && event.cakeTypeId === "strawberry")).toBe(true);
    expect(result.state.score).toBeGreaterThanOrEqual(100);
    expect(result.state.slots.every((slot) => (slot.plate?.slices.length ?? 0) <= 6)).toBe(true);
    expect(cakeTypesAt(result.state, "c3")).toContain("lemon");
  });

  it("clears the orange cake from the second screenshot by reordering transfers", () => {
    const initial = {
      ...state({
        a0: plate("a0", ["chocolate", "chocolate", "lemon"]),
        a2: plate("a2", ["lemon"]),
        a3: plate("a3", ["blueberry"]),
        b1: plate("b1", Array<CakeTypeId>(4).fill("chocolate")),
        b2: plate("b2", ["blueberry", "strawberry", "strawberry"]),
        c1: plate("c1", ["strawberry", "strawberry"]),
        c2: plate("c2", ["lemon", ...Array<CakeTypeId>(4).fill("orange")]),
        c3: plate("c3", ["mint"]),
        d1: plate("d1", ["lemon", "lemon"]),
        d2: plate("d2", Array<CakeTypeId>(4).fill("mint")),
        d3: plate("d3", ["chocolate", "chocolate"]),
        e0: plate("e0", [...Array<CakeTypeId>(5).fill("orange"), "strawberry"]),
        e1: plate("e1", ["mint", "mint"]),
        e2: plate("e2", ["chocolate", "chocolate", "chocolate", "strawberry"]),
        e3: plate("e3", Array<CakeTypeId>(4).fill("orange")),
      }),
      score: 2100,
      cakesCleared: 21,
      tray: [plate("incoming", ["blueberry", "lemon", "orange", "strawberry"]), plate("spare", ["blueberry", "lemon"])],
    };
    const result = placePlate(initial, "incoming", "d0");
    expect(result.state.score).toBe(2200);
    expect(result.state.cakesCleared).toBe(22);
    expect(cakeTypesAt(result.state, "d0").sort()).toEqual(["blueberry", "lemon", "lemon", "lemon", "strawberry", "strawberry"]);
    expect(cakeTypesAt(result.state, "e0")).toEqual([]);
    expect(cakeTypesAt(result.state, "d1")).toEqual([]);
    expect(result.events).toContainEqual({ type: "clear", slotId: "e0", cakeTypeId: "orange", score: 100 });
    expect(placePlate(initial, "incoming", "d0")).toEqual(result);
  });

  it("does not perform pointless back-and-forth transfers between mixed plates", () => {
    const initial = state({
      c2: plate("mixed-left", ["orange", "orange", "orange", "orange", "mint", "mint"]),
      c3: plate("mixed-right", ["orange", "orange", "chocolate", "chocolate", "chocolate"]),
    });
    expect(resolveBoard(initial, "c2")).toEqual({ state: initial, events: [], steps: [] });
  });

  it("reproduces the diagonal screenshot with only the legal strawberry transfer", () => {
    const initial = {
      ...state({
        b1: plate("strawberry-lemon", ["lemon", "lemon", ...Array<CakeTypeId>(4).fill("strawberry")]),
        b2: plate("mint-strawberry", [...Array<CakeTypeId>(5).fill("mint"), "strawberry"]),
        c1: plate("mint", ["mint", "mint"]),
        c2: plate("blueberry", ["blueberry"]),
      }),
      score: 100,
      cakesCleared: 1,
      tray: [plate("incoming", ["lemon", "strawberry"]), plate("spare", ["mint"])],
    };
    const result = placePlate(initial, "incoming", "a2");
    expect(result.events).toEqual([{ type: "transfer", sourceSlotId: "b2", targetSlotId: "a2", cakeTypeId: "strawberry", sliceCount: 1 }]);
    expect(cakeTypesAt(result.state, "a2")).toEqual(["lemon", "strawberry", "strawberry"]);
    expect(cakeTypesAt(result.state, "b1")).toEqual(cakeTypesAt(initial, "b1"));
    expect(cakeTypesAt(result.state, "b2")).toEqual(Array<CakeTypeId>(5).fill("mint"));
    expect(result.state.score).toBe(100);
    expect(() => replayResolution(result.startState, "a2", [{
      cakeTypeId: "strawberry", targetSlotId: "a2", completesCake: false, targetExistingCount: 1, targetFreeCapacity: 4,
      transfers: [{ type: "transfer", sourceSlotId: "b1", targetSlotId: "a2", cakeTypeId: "strawberry", sliceCount: 4 }],
    }])).toThrow(RangeError);
  });

  it("resolves a legal multi-hop completion in separate beats with the fewest slice hops", () => {
    const result = resolveBoard(state({
      b0: plate("donor", ["strawberry", "strawberry", "strawberry"]),
      b1: plate("relay", ["strawberry", "lemon", "lemon"]),
      b2: plate("target", ["strawberry", "strawberry"]),
    }), "b1");
    expect(result.state.cakesCleared).toBe(1);
    expect(result.steps.map((step) => step.events)).toEqual([
      [{ type: "transfer", sourceSlotId: "b2", targetSlotId: "b1", cakeTypeId: "strawberry", sliceCount: 2 }],
      [{ type: "transfer", sourceSlotId: "b1", targetSlotId: "b0", cakeTypeId: "strawberry", sliceCount: 3 }],
      [{ type: "clear", slotId: "b0", cakeTypeId: "strawberry", score: 100 }],
    ]);
    expect(cakeTypesAt(result.state, "b1")).toEqual(["lemon", "lemon"]);
  });

  it("preserves legitimate mixed full plates when neither can receive a slice", () => {
    const initial = state({
      c2: plate("mixed-blue", ["blueberry", ...Array<CakeTypeId>(5).fill("strawberry")]),
      c3: plate("mixed-lemon", ["lemon", ...Array<CakeTypeId>(5).fill("strawberry")]),
    });
    const result = resolveBoard(initial, "c2");
    expect(result.events).toEqual([]);
    expect(result.state).toEqual(initial);
  });

  it("resolves the same cake type again when a clear unlocks another merge", () => {
    const result = resolveBoard(state({
      a1: plate("five", ["strawberry", "strawberry", "strawberry", "strawberry", "strawberry"]),
      a2: plate("feeder", ["strawberry"]),
      b1: plate("origin", ["strawberry", "lemon"]),
      b2: plate("tail", ["strawberry"]),
    }), "b1");

    expect(result.events.map((event) => event.type === "transfer"
      ? `${event.sourceSlotId}>${event.targetSlotId}x${event.sliceCount}`
      : `clear:${event.slotId}`)).toEqual(["a2>a1x1", "clear:a1", "b2>b1x1"]);
    expect(cakeTypesAt(result.state, "b1").sort()).toEqual(["lemon", "strawberry", "strawberry"]);
    expect(cakeTypesAt(result.state, "b2")).toEqual([]);
  });

  it("groups resolution events into ordered animation steps", () => {
    const result = resolveBoard(state({
      a1: plate("five", ["strawberry", "strawberry", "strawberry", "strawberry", "strawberry"]),
      a2: plate("feeder", ["strawberry"]),
      b1: plate("origin", ["strawberry", "lemon"]),
      b2: plate("tail", ["strawberry"]),
    }), "b1");

    expect(result.steps.map((step) => step.events.map((event) => event.type))).toEqual([
      ["transfer"],
      ["clear"],
      ["transfer"],
    ]);
    expect(result.steps.flatMap((step) => step.events)).toEqual(result.events);
    expect(result.steps.at(-1)?.state.slots).toEqual(result.state.slots);
  });

  it("gathers adjacent branches before emptying the origin or disconnecting a donor", () => {
    const result = resolveBoard(state({
      c2: plate("origin", ["strawberry"]), c3: plate("strong-target", ["strawberry", "strawberry"]), d2: plate("outer-source", ["strawberry"]),
    }), "c2");
    const strawberryTransfers = result.events.filter((event) => event.type === "transfer" && event.cakeTypeId === "strawberry");
    expect(strawberryTransfers).toHaveLength(2);
    expect(cakeTypesAt(result.state, "c2")).toEqual(["strawberry", "strawberry", "strawberry", "strawberry"]);
    expect(cakeTypesAt(result.state, "d2")).toEqual([]);
    expect(cakeTypesAt(result.state, "c3")).toEqual([]);
  });

  it("clears the orange target, then prefers equally economical outward consolidation", () => {
    const result = resolveBoard(state({
      a0: plate("orange-five", ["orange", "orange", "orange", "orange", "orange"]),
      a1: plate("origin", ["blueberry", "strawberry", "orange"]),
      a2: plate("right", ["blueberry", "strawberry"]),
    }), "a1");

    expect(result.events.map((event) => event.type === "transfer"
      ? `${event.sourceSlotId}>${event.targetSlotId}x${event.sliceCount}:${event.cakeTypeId}`
      : `clear:${event.slotId}`)).toEqual([
      "a1>a0x1:orange",
      "clear:a0",
      "a1>a2x1:blueberry",
      "a1>a2x1:strawberry",
    ]);
    expect(cakeTypesAt(result.state, "a0")).toEqual([]);
    expect(cakeTypesAt(result.state, "a1")).toEqual([]);
    expect(cakeTypesAt(result.state, "a2").sort()).toEqual(["blueberry", "blueberry", "strawberry", "strawberry"]);
    expect(result.state.cakesCleared).toBe(1);
    expect(result.state.score).toBe(100);
  });
});
