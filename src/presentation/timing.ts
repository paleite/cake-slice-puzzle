import type { ResolveStep } from "../game/types";
import type { Presentation } from "./model";

export const STEP_TIMING = {
  activationMs: 300,
  rotateMs: 140,
  transferMs: 300,
  transferStaggerMs: 45,
  landingMs: 180,
  clearMs: 420,
  clearStaggerMs: 65,
  clearBurstAtMs: 120,
  clearBurstMs: 340,
  comboBurstMs: 480,
  settleMs: 240,
} as const;

/** Long chains gradually speed up after the first few beats so a large
 * cascade never exceeds a comfortable total presentation budget. */
export function getCascadeScale(presentation: Pick<Presentation, "steps">, stepIndex: number): number {
  if (presentation.steps.length <= 4) { return 1; }
  const extraSteps = Math.max(0, stepIndex - 2);
  return Math.max(.72, 1 - extraSteps * .08);
}

export function getTransferFlightTiming(step: ResolveStep, scale = 1): Readonly<{ durationMs: number; staggerMs: number }> {
  const sliceCount = step.events.reduce(
    (total, event) => total + (event.type === "transfer" ? event.sliceCount : 0),
    0,
  );
  return {
    durationMs: STEP_TIMING.transferMs * scale,
    staggerMs: sliceCount > 1 ? STEP_TIMING.transferStaggerMs * scale : 0,
  };
}

export function getClearDelays(step: ResolveStep, scale = 1): readonly number[] {
  const clearCount = step.events.filter((event) => event.type === "clear").length;
  return Array.from({ length: clearCount }, (_, index) => index * STEP_TIMING.clearStaggerMs * scale);
}

export function getStepDurationMs(step: ResolveStep | undefined, scale = 1): number {
  if (step === undefined) { return 0; }
  const transferCount = step.events.reduce(
    (total, event) => total + (event.type === "transfer" ? event.sliceCount : 0),
    0,
  );
  const clearCount = step.events.filter((event) => event.type === "clear").length;
  if (transferCount > 0 && clearCount > 0) {
    return Math.max(
      (STEP_TIMING.transferMs + (transferCount - 1) * STEP_TIMING.transferStaggerMs) * scale,
      (STEP_TIMING.clearMs + (clearCount - 1) * STEP_TIMING.clearStaggerMs) * scale,
    );
  }
  if (clearCount > 0) {
    return (STEP_TIMING.clearMs + (clearCount - 1) * STEP_TIMING.clearStaggerMs) * scale;
  }
  return (STEP_TIMING.transferMs + Math.max(0, transferCount - 1) * STEP_TIMING.transferStaggerMs) * scale;
}

export function getBeatDurationMs(presentation: Presentation): number {
  if (presentation.phase === "activate") { return STEP_TIMING.activationMs; }
  const scale = getCascadeScale(presentation, presentation.index);
  if (presentation.phase === "rotate") { return STEP_TIMING.rotateMs * scale; }
  if (presentation.phase === "settle") { return STEP_TIMING.settleMs; }
  return getStepDurationMs(presentation.steps[presentation.index], scale);
}
