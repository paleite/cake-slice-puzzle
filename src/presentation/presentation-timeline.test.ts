import { describe, expect, it } from "vitest";

import { createEmptySlots } from "../game/geometry";
import type { ClearEvent, GameState, ResolveStep, TransferEvent } from "../game/types";
import type { Presentation } from "./model";
import { buildPresentationTimeline, getCurrentTimedBeat } from "./presentation-timeline";

function state(cakesCleared = 0): GameState {
  return {
    slots: createEmptySlots(),
    tray: [],
    score: cakesCleared * 100,
    cakesCleared,
    status: "playing",
    randomSeed: 1,
  };
}

const transferTwo: TransferEvent = {
  type: "transfer",
  sourceSlotId: "b2",
  targetSlotId: "b1",
  cakeTypeId: "strawberry",
  sliceCount: 2,
};
const clearOne: ClearEvent = { type: "clear", slotId: "b1", cakeTypeId: "strawberry", score: 100 };
const clearTwo: ClearEvent = { type: "clear", slotId: "a1", cakeTypeId: "mint", score: 100 };

function presentation(steps: readonly ResolveStep[]): Presentation {
  return {
    id: 7,
    placedSlotId: "b2",
    startState: state(),
    steps,
    index: 0,
    phase: steps[0].events.some((event) => event.type === "transfer") ? "activate" : "resolve",
    startedAt: 100,
    phaseStartedAt: 100,
  };
}

describe("presentation timeline", () => {
  it("schedules staggered landings, overlapped clear bursts, and a combo burst", () => {
    const steps: ResolveStep[] = [
      { state: state(), events: [transferTwo] },
      { state: state(1), events: [clearOne] },
      { state: state(2), events: [clearTwo] },
    ];
    const timeline = buildPresentationTimeline(presentation(steps));
    expect(timeline.beats.map(({ index, phase, startMs, durationMs }) => [index, phase, startMs, durationMs])).toEqual([
      [0, "activate", 0, 300],
      [0, "rotate", 300, 140],
      [0, "resolve", 440, 345],
      [1, "resolve", 785, 420],
      [2, "resolve", 1205, 420],
      [3, "settle", 1625, 240],
    ]);

    const landings = timeline.effects.filter((effect) => effect.kind === "landing");
    expect(landings.map((effect) => effect.startMs)).toEqual([740, 785]);
    expect(landings.every((effect) => effect.durationMs === 180)).toBe(true);
    const clears = timeline.effects.filter((effect) => effect.kind === "clear");
    expect(clears.map((effect) => [effect.slotId, effect.flavor, effect.startMs])).toEqual([
      ["b1", "strawberry", 905],
      ["a1", "mint", 1325],
    ]);
    expect(timeline.effects.filter((effect) => effect.kind === "combo").map((effect) => effect.startMs)).toEqual([1325]);

    // Landing and clear tails overlap the following beat, and settle covers the final tail.
    expect(landings[0].startMs + landings[0].durationMs).toBeGreaterThan(785);
    expect(clears[0].startMs + clears[0].durationMs).toBeGreaterThan(1205);
    expect(timeline.visualEndMs).toBe(1865);
  });

  it("finds the active beat by index and phase", () => {
    const steps: ResolveStep[] = [
      { state: state(), events: [transferTwo] },
      { state: state(1), events: [clearOne] },
    ];
    const timeline = buildPresentationTimeline(presentation(steps));
    const clearing: Presentation = { ...presentation(steps), index: 1, phase: "resolve" };
    expect(getCurrentTimedBeat(clearing, timeline)).toMatchObject({ index: 1, phase: "resolve", startMs: 785, durationMs: 420 });
    const settling: Presentation = { ...presentation(steps), index: 2, phase: "settle" };
    expect(getCurrentTimedBeat(settling, timeline)).toMatchObject({ index: 2, phase: "settle", startMs: 1205, durationMs: 240 });
  });

  it("compresses later beats on a long cascade", () => {
    const steps: ResolveStep[] = Array.from({ length: 5 }, (_, index) => ({
      state: state(index + 1),
      events: [{ ...clearOne, slotId: "b1" }],
    }));
    const timeline = buildPresentationTimeline(presentation(steps));
    const resolves = timeline.beats.filter((beat) => beat.phase === "resolve");
    expect(resolves[0].durationMs).toBe(420);
    expect(resolves[3].durationMs).toBeCloseTo(420 * .92);
    expect(resolves[4].durationMs).toBeCloseTo(420 * .84);
  });
});
