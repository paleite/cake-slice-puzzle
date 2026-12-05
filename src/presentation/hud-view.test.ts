import { describe, expect, it } from "vitest";

import { createEmptySlots } from "../game/geometry";
import type { ClearEvent, GameEvent, GameState, ResolveStep, TransferEvent } from "../game/types";
import { buildHudView, buildTrayView, getComboCelebration } from "./hud-view";
import type { Presentation, PresentationPhase } from "./model";

function state(score = 0, cakesCleared = 0): GameState {
  return {
    slots: createEmptySlots(),
    tray: [{ id: "tray", slices: [{ cakeTypeId: "lemon" }] }],
    score,
    cakesCleared,
    status: "playing",
    randomSeed: 1,
  };
}

const transfer: TransferEvent = {
  type: "transfer",
  sourceSlotId: "b2",
  targetSlotId: "b1",
  cakeTypeId: "strawberry",
  sliceCount: 3,
};
const clear: ClearEvent = { type: "clear", slotId: "b1", cakeTypeId: "strawberry", score: 100 };

const steps: ResolveStep[] = [
  { state: state(0, 0), events: [transfer] },
  { state: state(100, 1), events: [clear] },
];

function presentation(index: number, phase: PresentationPhase): Presentation {
  return { id: 1, placedSlotId: "b2", startState: state(0, 0), steps, index, phase };
}

describe("hud view", () => {
  it("describes rotation, the merge, the clear, and the settled events", () => {
    const rotating = buildHudView(state(100, 1), presentation(0, "rotate"), [clear]);
    expect(rotating).toMatchObject({
      score: 0,
      cakesCleared: 0,
      message: "Aligning slices…",
      phase: "presenting",
    });

    const merging = buildHudView(state(100, 1), presentation(0, "resolve"), [clear]);
    expect(merging).toMatchObject({
      score: 0,
      cakesCleared: 0,
      message: "3 slices merged",
    });

    const clearing = buildHudView(state(100, 1), presentation(1, "resolve"), [clear]);
    expect(clearing).toMatchObject({
      score: 100,
      cakesCleared: 1,
      message: "Cake cleared +100",
    });

    expect(buildHudView(state(100, 1), presentation(2, "settle"), [clear])).toMatchObject({
      score: 100,
      cakesCleared: 1,
      message: "Cake cleared +100",
    });
  });

  it("falls back to the last settled events", () => {
    const events: GameEvent[] = [clear];
    expect(buildHudView(state(100, 1), null, events)).toMatchObject({
      score: 100,
      cakesCleared: 1,
      message: "Cake cleared +100",
      phase: "idle",
    });
    expect(buildHudView(state(), null, []).message).toBe("Build complete cakes of six matching slices.");
  });

  it("stages the tray while a presentation is running", () => {
    const active = presentation(0, "rotate");
    const staged = buildTrayView({ tray: [] }, active);
    expect(staged.isResolving).toBe(true);
    expect(staged.slots).toEqual([
      { id: "left", plate: active.startState.tray[0] },
      { id: "center", plate: null },
      { id: "right", plate: null },
    ]);
    expect(buildTrayView({ tray: [] }, null)).toEqual({ slots: [
      { id: "left", plate: null }, { id: "center", plate: null }, { id: "right", plate: null },
    ], isResolving: false });
  });

  it("retains three tray slots while the final plate resolves and until refill", () => {
    const refill = [
      { id: "next-1", slices: [{ cakeTypeId: "lemon" as const }] },
      { id: "next-2", slices: [{ cakeTypeId: "mint" as const }] },
      { id: "next-3", slices: [{ cakeTypeId: "strawberry" as const }] },
    ];
    const emptyStart = { ...state(), tray: [] };
    for (const [index, phase] of [[0, "rotate"], [0, "resolve"], [1, "resolve"], [2, "settle"]] as const) {
      const active = { ...presentation(index, phase), startState: emptyStart };
      expect(buildTrayView({ tray: refill }, active)).toEqual({
        slots: [{ id: "left", plate: null }, { id: "center", plate: null }, { id: "right", plate: null }],
        isResolving: true,
      });
    }
    expect(buildTrayView({ tray: refill }, null)).toEqual({ slots: [
      { id: "left", plate: refill[0] }, { id: "center", plate: refill[1] }, { id: "right", plate: refill[2] },
    ], isResolving: false });
    for (let count = 0; count <= refill.length; count++) {
      const tray = refill.slice(0, count);
      expect(buildTrayView({ tray }, null).slots).toEqual([
        { id: "left", plate: tray[0] ?? null },
        { id: "center", plate: tray[1] ?? null },
        { id: "right", plate: tray[2] ?? null },
      ]);
    }
  });

  it("summarizes a combo only after its presentation and supports unknown higher tiers", () => {
    const events = [clear, { ...clear, score: 400 }];
    expect(getComboCelebration([clear])).toBeNull();
    expect(getComboCelebration(events)).toEqual({ count: 2, label: "Double!", points: 500 });
    expect(buildHudView(state(500, 2), presentation(2, "settle"), events).combo).toBeNull();
    expect(buildHudView(state(500, 2), null, events)).toMatchObject({ combo: { count: 2, points: 500 }, message: "Double! +500" });
    expect(getComboCelebration(Array.from({ length: 6 }, () => clear))?.label).toBe("6× combo!");
  });

  it("presents one current score at a time through consecutive clears", () => {
    const start = state(600, 6);
    const secondClear: ClearEvent = { ...clear, score: 400 };
    const cascade = [
      { state: state(600, 6), events: [transfer] },
      { state: state(700, 7), events: [clear] },
      { state: state(1100, 8), events: [secondClear] },
    ];
    const base = { ...presentation(0, "rotate"), startState: start, steps: cascade };
    expect(buildHudView(state(1100, 8), base, [clear, secondClear]).score).toBe(600);
    expect(buildHudView(state(1100, 8), { ...base, index: 1, phase: "resolve" }, [clear, secondClear]).score).toBe(700);
    expect(buildHudView(state(1100, 8), { ...base, index: 2, phase: "resolve" }, [clear, secondClear]).score).toBe(1100);
    expect(buildHudView(state(1100, 8), null, [clear, secondClear]).score).toBe(1100);
  });
});
