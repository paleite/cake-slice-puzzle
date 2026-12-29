import { describe, expect, it } from "vitest";

import { createEmptySlots } from "../game/geometry";
import { resolveBoard } from "../game/resolver";
import type { CakeTypeId, ClearEvent, GameState, Plate, ResolveStep, SlotId, TransferEvent } from "../game/types";
import { buildBoardView, getSlotCenter } from "./board-view";
import { positionedSectors, visibleSectors } from "./cake-geometry";
import type { Presentation, PresentationPhase } from "./model";
import { normalizeAngle, sortSlicesByType } from "./plate-geometry";
import { interpolateSectorOffsets } from "./sector-motion";

function plate(id: string, types: CakeTypeId[]): Plate {
  return { id, slices: types.map((cakeTypeId) => ({ cakeTypeId })) };
}

function state(plates: Partial<Record<SlotId, Plate>>): GameState {
  return {
    slots: createEmptySlots().map((slot) => ({ ...slot, plate: plates[slot.id] ?? null })),
    tray: [],
    score: 0,
    cakesCleared: 0,
    status: "playing",
    randomSeed: 1,
  };
}

const transfer: TransferEvent = {
  type: "transfer",
  sourceSlotId: "b2",
  targetSlotId: "b1",
  cakeTypeId: "strawberry",
  sliceCount: 1,
};
const clear: ClearEvent = { type: "clear", slotId: "b1", cakeTypeId: "strawberry", score: 100 };

function presentation(index: number, phase: PresentationPhase = "rotate"): Presentation {
  const start = state({
    b1: plate("five", Array<CakeTypeId>(5).fill("strawberry")),
    b2: plate("one", ["strawberry"]),
  });
  const afterTransfer = state({ b1: plate("five", Array<CakeTypeId>(6).fill("strawberry")) });
  const afterClear = state({});
  const steps: ResolveStep[] = [
    { state: afterTransfer, events: [transfer] },
    { state: afterClear, events: [clear] },
  ];
  return { id: 7, placedSlotId: "b2", startState: start, steps, index, phase };
}

describe("board view", () => {
  it("falls back to the settled board without a presentation", () => {
    const current = state({ b1: plate("one", ["lemon"]) });
    const view = buildBoardView({ slots: current.slots }, null);
    expect(view.slots).toBe(current.slots);
    expect(view.isAnimating).toBe(false);
    expect(view.flights).toEqual([]);
    expect(view.clearingSlotIds.size).toBe(0);
    expect(view.placedSlotId).toBeNull();
    expect(view.plateRotations.size).toBe(0);
    expect(view.hiddenSliceIndexes.size).toBe(0);
  });

  it("makes room on the rotated target by hiding the incoming sorted wedges", () => {
    const view = buildBoardView({ slots: [] }, presentation(0, "rotate"));

    expect(view.isAnimating).toBe(true);
    expect(view.placedSlotId).toBe("b2");
    expect(view.slots.find((slot) => slot.id === "b2")?.plate?.slices).toHaveLength(1);
    expect(view.slots.find((slot) => slot.id === "b1")?.plate?.slices).toHaveLength(6);
    expect(view.hiddenSliceIndexes.get("b1")).toEqual(new Set([5]));
    expect(view.flights).toEqual([]);
    expect(view.clearingSlotIds.size).toBe(0);
    expect(view.arrivedSlotIds.size).toBe(0);
    expect(view.plateRotations.get("b2")).toBe(-120);
    expect(view.plateRotations.get("b1")).toBe(120);
  });

  it("hides departing source sectors and lands flights in the hidden target wedges", () => {
    const view = buildBoardView({ slots: [] }, presentation(0, "resolve"));

    expect(view.placedSlotId).toBe("b2");
    expect(view.slots.find((slot) => slot.id === "b2")?.plate?.slices).toHaveLength(1);
    expect(view.hiddenSliceIndexes.get("b2")).toEqual(new Set([0]));
    expect(view.slots.find((slot) => slot.id === "b1")?.plate?.slices).toHaveLength(6);
    expect(view.hiddenSliceIndexes.get("b1")).toEqual(new Set([5]));
    expect(view.flights).toEqual([{
      targetSectorIndex: 5,
      event: transfer,
      from: getSlotCenter("b2"),
      to: getSlotCenter("b1"),
      spinFrom: 240,
      spinTo: 60,
      delayMs: 0,
      durationMs: 300,
    }]);
    expect(view.clearingSlotIds.size).toBe(0);
    expect(view.arrivedSlotIds.size).toBe(0);
    expect(view.plateRotations.get("b2")).toBe(-120);
  });

  it("creates one landing per transferred slice, each in the next hidden target wedge", () => {
    const start = state({
      b1: plate("two", Array<CakeTypeId>(2).fill("strawberry")),
      b2: plate("source", Array<CakeTypeId>(2).fill("strawberry")),
    });
    const transferTwo: TransferEvent = { ...transfer, sliceCount: 2 };
    const after = state({ b1: plate("four", Array<CakeTypeId>(4).fill("strawberry")) });
    const active: Presentation = {
      id: 8,
      placedSlotId: "b2",
      startState: start,
      steps: [{ state: after, events: [transferTwo] }],
      index: 0,
      phase: "resolve",
    };

    const view = buildBoardView({ slots: [] }, active);

    expect(view.flights).toHaveLength(2);
    expect(view.flights.map((flight) => flight.targetSectorIndex)).toEqual([2, 3]);
    expect(new Set(view.flights.map((flight) => `${flight.event.targetSlotId}:${flight.targetSectorIndex}`)).size).toBe(view.flights.length);
    expect(view.flights.map((flight) => [flight.spinFrom, flight.spinTo])).toEqual([
      [240, 60],
      [300, 120],
    ]);
    expect(view.flights.map((flight) => flight.delayMs)).toEqual([0, 45]);
    expect(view.flights.every((flight) => flight.durationMs === 300)).toBe(true);
    expect(view.hiddenSliceIndexes.get("b1")).toEqual(new Set([2, 3]));
    expect(view.hiddenSliceIndexes.get("b2")).toEqual(new Set([0, 1]));
  });

  it("hides the incoming wedge at its color-sorted position", () => {
    const start = state({
      b1: plate("target", ["lemon", "strawberry"]),
      b2: plate("source", ["blueberry", "lemon"]),
    });
    const after = state({
      b1: plate("target", ["lemon", "strawberry", "lemon"]),
      b2: plate("source", ["blueberry"]),
    });
    const transferLemon: TransferEvent = { ...transfer, cakeTypeId: "lemon" };
    const active: Presentation = {
      id: 9,
      placedSlotId: "b2",
      startState: start,
      steps: [{ state: after, events: [transferLemon] }],
      index: 0,
      phase: "resolve",
    };

    const view = buildBoardView({ slots: [] }, active);

    expect(view.slots.find((slot) => slot.id === "b1")?.plate?.slices).toHaveLength(3);
    expect(view.hiddenSliceIndexes.get("b1")).toEqual(new Set([1]));
    expect(view.plateRotations.get("b1")).toBe(0);
    expect(view.hiddenSliceIndexes.get("b2")).toEqual(new Set([1]));
    expect(view.slots.find((slot) => slot.id === "b2")?.plate?.slices).toHaveLength(2);
  });

  it("removes the outer orange slices from the screenshot without shifting the surviving cake", () => {
    const start = state({
      d0: plate("orange-target", Array<CakeTypeId>(4).fill("orange")),
      e0: plate("mixed-source", ["chocolate", ...Array<CakeTypeId>(5).fill("orange")]),
    });
    const result = resolveBoard(start, "d0");
    const active: Presentation = {
      id: 15, placedSlotId: "d0", startState: start, steps: result.steps, index: 0, phase: "resolve",
    };
    const view = buildBoardView(start, active);
    expect(view.hiddenSliceIndexes.get("e0")).toEqual(new Set([4, 5]));
    expect(view.sectorMotions.has("e0")).toBe(false);
    const rotation = view.plateRotations.get("e0") ?? 0;
    expect(view.flights.map((flight) => flight.spinFrom)).toEqual([4, 5].map((index) => normalizeAngle(index * 60 + rotation)));
    const next = buildBoardView(start, { ...active, index: 1 });
    const source = view.slots.find((slot) => slot.id === "e0")?.plate;
    const remaining = next.slots.find((slot) => slot.id === "e0")?.plate;
    if (!source || !remaining) { throw new Error("Expected surviving source cake"); }
    const positions = (wedges: ReturnType<typeof positionedSectors>) => wedges.map(({ flavor, start: startAngle }) => [flavor, normalizeAngle(startAngle)]);
    expect(positions(positionedSectors(visibleSectors(sortSlicesByType(source.slices), view.hiddenSliceIndexes.get("e0")), rotation)))
      .toEqual(positions(positionedSectors(visibleSectors(sortSlicesByType(remaining.slices)), next.plateRotations.get("e0") ?? 0)));
  });

  it("animates source compaction and target gap preparation with matching angular endpoints", () => {
    const start = state({
      b1: plate("target", ["lemon", "strawberry"]),
      b2: plate("source", ["blueberry", "lemon", "lemon", "mint"]),
    });
    const event: TransferEvent = { ...transfer, cakeTypeId: "lemon", sliceCount: 1 };
    const after = state({
      b1: plate("target", ["lemon", "lemon", "strawberry"]),
      b2: plate("source", ["blueberry", "lemon", "mint"]),
    });
    const active: Presentation = {
      id: 16, placedSlotId: "b2", startState: start, steps: [{ state: after, events: [event] }], index: 0, phase: "rotate",
    };
    const rotating = buildBoardView(after, active);
    const resolving = buildBoardView(after, { ...active, phase: "resolve" });
    const receivingMotion = rotating.sectorMotions.get("b1");
    const departingMotion = resolving.sectorMotions.get("b2");
    if (!receivingMotion || !departingMotion) { throw new Error("Expected both sector animations"); }
    expect(interpolateSectorOffsets(receivingMotion, 0)).toEqual([0, 0, -60, 0, 0, 0]);
    expect(interpolateSectorOffsets(receivingMotion, 1)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(resolving.hiddenSliceIndexes.get("b2")).toEqual(new Set([2]));
    expect(interpolateSectorOffsets(departingMotion, .5)).toEqual([0, 0, 0, -30, 0, 0]);
    expect(interpolateSectorOffsets(departingMotion, 1)).toEqual([0, 0, 0, -60, 0, 0]);
    const sourceRotation = resolving.plateRotations.get("b2") ?? 0;
    expect(resolving.flights[0].spinFrom).toBe(normalizeAngle(120 + sourceRotation));
    expect(resolving.sectorMotions.has("b1")).toBe(false);
  });

  it("marks the previous transfer target as arrived and the clearing slot during a clear step", () => {
    const view = buildBoardView({ slots: [] }, presentation(1, "resolve"));

    expect(view.placedSlotId).toBeNull();
    expect(view.slots.find((slot) => slot.id === "b1")?.plate?.slices).toHaveLength(6);
    expect(view.hiddenSliceIndexes.size).toBe(0);
    expect(view.clearingSlotIds.has("b1")).toBe(true);
    expect(view.clearDelays.get("b1")).toBe(0);
    expect(view.arrivedSlotIds.has("b1")).toBe(true);
    expect(view.flights).toEqual([]);
  });


  it("keeps the two-way blueberry/strawberry swap rotations aligned", () => {
    const start = state({
      a0: plate("orange-five", ["orange", "orange", "orange", "orange", "orange"]),
      a1: plate("origin", ["blueberry", "strawberry", "orange"]),
      a2: plate("right", ["blueberry", "strawberry"]),
    });
    // Exercise an explicit legal swap, independent of the optimizer's
    // preferred direction. This test owns the presentation trace.
    const orangeEvent: TransferEvent = { type: "transfer", sourceSlotId: "a1", targetSlotId: "a0", cakeTypeId: "orange", sliceCount: 1 };
    const blueEvent: TransferEvent = { type: "transfer", sourceSlotId: "a2", targetSlotId: "a1", cakeTypeId: "blueberry", sliceCount: 1 };
    const swapEvent: TransferEvent = { type: "transfer", sourceSlotId: "a1", targetSlotId: "a2", cakeTypeId: "strawberry", sliceCount: 1 };
    const remaining = { a1: plate("origin", ["blueberry", "strawberry"]), a2: plate("right", ["blueberry", "strawberry"]) };
    const swapSteps: ResolveStep[] = [
      { state: state({ ...remaining, a0: plate("orange-five", Array<CakeTypeId>(6).fill("orange")) }), events: [orangeEvent] },
      { state: state(remaining), events: [{ type: "clear", slotId: "a0", cakeTypeId: "orange", score: 100 }] },
      { state: state({ a1: plate("origin", ["blueberry", "strawberry", "blueberry"]), a2: plate("right", ["strawberry"]) }), events: [blueEvent] },
      { state: state({ a1: plate("origin", ["blueberry", "blueberry"]), a2: plate("right", ["strawberry", "strawberry"]) }), events: [swapEvent] },
    ];
    const base: Presentation = {
      id: 12,
      placedSlotId: "a1",
      startState: start,
      steps: swapSteps,
      index: 2,
      phase: "rotate",
    };

    const blueRotate = buildBoardView({ slots: [] }, base);
    expect(blueRotate.plateRotations.get("a1")).toBe(0);
    expect(blueRotate.plateRotations.get("a2")).toBe(-120);

    const blueResolve = buildBoardView({ slots: [] }, { ...base, phase: "resolve" });
    expect(blueResolve.flights.map((flight) => [
      flight.event.sourceSlotId,
      flight.event.targetSlotId,
      flight.event.cakeTypeId,
      flight.spinFrom,
      flight.spinTo,
    ])).toEqual([["a2", "a1", "blueberry", 240, 60]]);

    const red: Presentation = { ...base, index: 3 };
    const redRotate = buildBoardView({ slots: [] }, red);
    expect(redRotate.plateRotations.get("a1")).toBe(-60);
    expect(redRotate.plateRotations.get("a2")).toBe(180);

    const redResolve = buildBoardView({ slots: [] }, { ...red, phase: "resolve" });
    expect(redResolve.flights.map((flight) => [
      flight.event.sourceSlotId,
      flight.event.targetSlotId,
      flight.event.cakeTypeId,
      flight.spinFrom,
      flight.spinTo,
    ])).toEqual([["a1", "a2", "strawberry", 60, -120]]);
  });

  it("settles plates back to their base rotation after the final step", () => {
    const view = buildBoardView({ slots: [] }, presentation(2, "settle"));

    expect(view.isAnimating).toBe(true);
    expect(view.placedSlotId).toBeNull();
    expect(view.slots.every((slot) => slot.plate === null)).toBe(true);
    expect(view.plateRotations.size).toBe(0);
    expect(view.hiddenSliceIndexes.size).toBe(0);
    expect(view.flights).toEqual([]);
    expect(view.clearingSlotIds.size).toBe(0);
  });

  it("maps grid slots to world centers", () => {
    expect(getSlotCenter("a0")).toEqual({ x: -165, y: -212 });
    expect(getSlotCenter("e3")).toEqual({ x: 165, y: 212 });
  });
});
