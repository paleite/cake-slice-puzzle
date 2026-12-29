import type { CakeTypeId, ResolveStep, SlotId } from "../game/types";
import type { Presentation, PresentationPhase } from "./model";
import {
  getCascadeScale,
  getClearDelays,
  getStepDurationMs,
  getTransferFlightTiming,
  STEP_TIMING,
} from "./timing";

export type TimedBeat = Readonly<{
  index: number;
  phase: PresentationPhase;
  startMs: number;
  durationMs: number;
  endMs: number;
}>;

export type BoardEffect = Readonly<{
  id: string;
  kind: "landing" | "clear" | "combo";
  slotId?: SlotId;
  flavor?: CakeTypeId;
  startMs: number;
  durationMs: number;
  seed: number;
}>;

export type PresentationTimeline = Readonly<{
  beats: readonly TimedBeat[];
  effects: readonly BoardEffect[];
  totalMs: number;
  visualEndMs: number;
}>;

function hasTransfer(step: ResolveStep | undefined): boolean {
  return step?.events.some((event) => event.type === "transfer") === true;
}

export function buildPresentationTimeline(presentation: Presentation): PresentationTimeline {
  const beats: TimedBeat[] = [];
  const effects: BoardEffect[] = [];
  let time = 0;
  const stepCount = presentation.steps.length;
  const totalClears = presentation.steps.reduce(
    (total, step) => total + step.events.filter((event) => event.type === "clear").length,
    0,
  );
  let clearsScheduled = 0;

  const addBeat = (index: number, phase: PresentationPhase, durationMs: number): TimedBeat => {
    const beat = { index, phase, startMs: time, durationMs, endMs: time + durationMs };
    beats.push(beat);
    time += durationMs;
    return beat;
  };

  for (let index = 0; index < stepCount; index += 1) {
    const step = presentation.steps[index];
    const scale = getCascadeScale(presentation, index);
    const transfer = hasTransfer(step);
    if (index === 0) {
      if (transfer) {
        addBeat(index, "activate", STEP_TIMING.activationMs);
        addBeat(index, "rotate", STEP_TIMING.rotateMs * scale);
      }
    } else if (transfer) {
      const priorTransfer = presentation.steps.slice(0, index).some(hasTransfer);
      if (priorTransfer) { addBeat(index, "rotate", STEP_TIMING.rotateMs * scale); }
      else { addBeat(index, "activate", STEP_TIMING.activationMs); }
    }

    const resolveBeat = addBeat(index, "resolve", getStepDurationMs(step, scale));
    if (transfer) {
      const transferStep = step;
      const { durationMs, staggerMs } = getTransferFlightTiming(transferStep, scale);
      let flightIndex = 0;
      for (const event of transferStep.events) {
        if (event.type !== "transfer") { continue; }
        for (let slice = 0; slice < event.sliceCount; slice += 1) {
          const arrival = resolveBeat.startMs + flightIndex * staggerMs + durationMs;
          effects.push({
            id: `landing:${presentation.id}:${index}:${flightIndex}`,
            kind: "landing",
            slotId: event.targetSlotId,
            flavor: event.cakeTypeId,
            startMs: arrival,
            durationMs: STEP_TIMING.landingMs * scale,
            seed: presentation.id * 7919 + index * 101 + flightIndex,
          });
          flightIndex += 1;
        }
      }
    }

    const delays = getClearDelays(step, scale);
    let clearIndex = 0;
    for (const event of step.events) {
      if (event.type !== "clear") { continue; }
      const delay = delays[clearIndex] ?? 0;
      const burstAt = resolveBeat.startMs + STEP_TIMING.clearBurstAtMs * scale + delay;
      effects.push({
        id: `clear:${presentation.id}:${index}:${clearIndex}`,
        kind: "clear",
        slotId: event.slotId,
        flavor: event.cakeTypeId,
        startMs: burstAt,
        durationMs: STEP_TIMING.clearBurstMs * scale,
        seed: presentation.id * 104729 + index * 1009 + clearIndex,
      });
      clearsScheduled += 1;
      if (clearsScheduled === totalClears && totalClears >= 2) {
        effects.push({
          id: `combo:${presentation.id}`,
          kind: "combo",
          startMs: burstAt,
          durationMs: STEP_TIMING.comboBurstMs * scale,
          seed: presentation.id * 15485863,
        });
      }
      clearIndex += 1;
    }
  }

  addBeat(stepCount, "settle", STEP_TIMING.settleMs);
  const visualEndMs = Math.max(
    time,
    ...effects.map((effect) => effect.startMs + effect.durationMs),
  );
  return { beats, effects, totalMs: time, visualEndMs };
}

export function getCurrentTimedBeat(presentation: Presentation, timeline: PresentationTimeline): TimedBeat | undefined {
  const targetPhase = presentation.phase;
  return timeline.beats.find((beat) => beat.index === presentation.index && beat.phase === targetPhase);
}
