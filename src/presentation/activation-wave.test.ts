import { describe, expect, it } from "vitest";

import { createEmptySlots } from "../game/geometry";
import { resolveBoard } from "../game/resolver";
import type { CakeTypeId, GameState, SlotId } from "../game/types";
import { buildActivationEdges, buildActivationWave, buildPotentialActivationWave } from "./activation-wave";
import { buildBoardView } from "./board-view";
import { createPresentation, finishPresentationStep, getPresentationScore } from "./model";
import { getBeatDurationMs,STEP_TIMING } from "./timing";

function state(plates: Partial<Record<SlotId, readonly CakeTypeId[]>>): GameState {
  return {
    slots: createEmptySlots().map((slot) => {
      const flavors = plates[slot.id];
      return flavors === undefined ? slot : { ...slot, plate: { id: slot.id, slices: flavors.map((cakeTypeId) => ({ cakeTypeId })) } };
    }),
    tray: [], score: 19500, cakesCleared: 50, status: "playing", randomSeed: 42,
  };
}

describe("activation wave", () => {
  it("explains a catalyst placement even when the origin never transfers", () => {
    const initial = state({
      b2: ["chocolate", "strawberry"],
      b1: ["strawberry", "strawberry", "strawberry", "strawberry"],
      a1: ["strawberry", "strawberry"],
      c2: ["mint"],
      d2: ["strawberry"],
      a3: ["strawberry"],
    });
    const result = resolveBoard(initial, "b2");
    expect(result.state.score).toBe(19600);
    expect(result.events).toEqual([
      { type: "transfer", sourceSlotId: "a1", targetSlotId: "b1", cakeTypeId: "strawberry", sliceCount: 2 },
      { type: "clear", slotId: "b1", cakeTypeId: "strawberry", score: 100 },
    ]);
    const presentation = createPresentation(1, "b2", initial, result.steps)!;
    expect(presentation.phase).toBe("activate");
    expect(getBeatDurationMs(presentation)).toBe(STEP_TIMING.activationMs);
    const marks = buildActivationWave(presentation);
    expect(marks.map(({ slotId, flavor, distance }) => ({ slotId, flavor, distance }))).toEqual([
      { slotId: "b2", flavor: "strawberry", distance: 0 },
      { slotId: "b1", flavor: "strawberry", distance: 1 },
      { slotId: "a1", flavor: "strawberry", distance: 2 },
    ]);
    expect(marks[0].delayMs).toBe(0);
    expect(marks.map((mark) => mark.delayMs)).toEqual([0, 65, 130]);
    const edges = buildActivationEdges(marks);
    expect(edges.map(({ from, to, flavor }) => ({ from, to, flavor }))).toEqual([
      { from: "b2", to: "b1", flavor: "strawberry" },
      { from: "b1", to: "a1", flavor: "strawberry" },
    ]);
    expect(edges.map((edge) => edge.delayMs)).toEqual([0, 65]);
    expect(edges.every((edge) => edge.durationMs >= 90)).toBe(true);
    expect(marks.every((mark) => mark.durationMs === 280)).toBe(true);
    expect(marks.some((mark) => mark.delayMs + mark.durationMs > STEP_TIMING.activationMs)).toBe(true);
    expect(marks.every((mark) => mark.delayMs + mark.durationMs <= STEP_TIMING.activationMs + STEP_TIMING.rotateMs)).toBe(true);
    const view = buildBoardView(result.state, presentation);
    expect(view.slots).toBe(initial.slots);
    expect(view.isAnimating).toBe(true);
    expect(view.plateRotations.size).toBe(0);
    expect(view.hiddenSliceIndexes.size).toBe(0);
    expect(view.flights).toEqual([]);
    expect(getPresentationScore(presentation)).toBe(19500);
    const rotated = finishPresentationStep(presentation)!;
    expect(rotated.phase).toBe("rotate");
    expect(buildActivationWave(rotated)).toEqual(marks);
    const resolving = finishPresentationStep(rotated)!;
    expect(buildActivationWave(resolving)).toEqual([]);
    expect(buildActivationWave({ ...rotated, index: 1 })).toEqual([]);
    expect(buildActivationWave(null)).toEqual([]);
    expect(result.state.slots.find((slot) => slot.id === "b2")?.plate).toEqual(initial.slots.find((slot) => slot.id === "b2")?.plate);
  });

  it("keeps independent flavor connectivity and does not traverse other colors", () => {
    const initial = state({ b1: ["mint", "lemon"], a1: ["mint"], a0: ["mint"], b0: ["lemon"], c0: ["lemon"], c1: ["orange"] });
    const result = resolveBoard(initial, "b1");
    const presentation = createPresentation(1, "b1", initial, result.steps)!;
    const marks = buildActivationWave(presentation);
    expect(marks.filter((mark) => mark.flavor === "mint").map((mark) => mark.slotId)).toEqual(["b1", "a1", "a0"]);
    expect(marks.filter((mark) => mark.flavor === "lemon").map((mark) => mark.slotId)).toEqual(["b1", "b0", "c0"]);
    expect(marks.some((mark) => mark.slotId === "c1")).toBe(false);
  });
});

it("previews only origin-connected flavors with neighbors before the exact result exists", () => {
  const initial = state({ b1: ["mint", "lemon", "orange"], a1: ["mint"], a0: ["mint"], b0: ["lemon"], c1: ["strawberry"] });
  const marks = buildPotentialActivationWave({ startState: initial, targetSlotId: "b1" });
  expect(marks.filter(mark => mark.flavor === "mint").map(mark => mark.slotId)).toEqual(["b1", "a1", "a0"]);
  expect(marks.filter(mark => mark.flavor === "lemon").map(mark => mark.slotId)).toEqual(["b1", "b0"]);
  expect(marks.some(mark => mark.flavor === "orange" || mark.slotId === "c1")).toBe(false);
  expect(buildPotentialActivationWave({ startState: state({ b1: ["orange"] }), targetSlotId: "b1" })).toEqual([]);
});
