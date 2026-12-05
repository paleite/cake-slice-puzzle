import { useLayoutEffect, useRef, useState } from "react";

import { isPageSuspended } from "../lib/page-lifecycle";
import { cancelOwnedFrame,requestOwnedFrame } from "../lib/performance-debug";
import { prefersReducedMotion } from "../presentation/motion";
import { getRotationDelta } from "../presentation/plate-geometry";
import { STEP_TIMING } from "../presentation/timing";

/** Interpolate projected geometry, not the flattened SVG; resolve beats snap exactly. */
export function useCakeRotation(target: number, animate: boolean): number {
  const [angle, setAngle] = useState(target);
  const currentAngleRef = useRef(target);
  useLayoutEffect(() => {
    const from = currentAngleRef.current;
    const delta = getRotationDelta(from, target);
    if (isPageSuspended() || !animate || prefersReducedMotion() || Math.abs(delta) < 0.001) {
      currentAngleRef.current = target;
      setAngle(target);
      return;
    }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      if (isPageSuspended()) { return; }
      const progress = Math.min(1, (now - started) / STEP_TIMING.rotateMs);
      const eased = progress * progress * (3 - 2 * progress);
      currentAngleRef.current = from + delta * eased;
      setAngle(currentAngleRef.current);
      if (progress < 1) { frame = requestOwnedFrame(tick); }
    };
    frame = requestOwnedFrame(tick);
    return () => cancelOwnedFrame(frame);
  }, [target, animate]);
  return animate ? angle : target;
}

export function useFlightProgress(durationMs: number): number {
  const [progress, setProgress] = useState(0);
  useLayoutEffect(() => {
    if (isPageSuspended() || prefersReducedMotion()) { return; }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      if (isPageSuspended()) { return; }
      const next = Math.min(1, (now - started) / durationMs);
      setProgress(next);
      if (next < 1) { frame = requestOwnedFrame(tick); }
    };
    frame = requestOwnedFrame(tick);
    return () => cancelOwnedFrame(frame);
  }, [durationMs]);
  return prefersReducedMotion() ? 1 : progress;
}

/** A phase-keyed clock: new beats start at zero, never at the prior beat's progress. */
export function useSectorMotionProgress(beatKey: string | undefined, durationMs: number): number {
  const [frame, setFrame] = useState<{ beatKey: string; progress: number } | null>(null);
  useLayoutEffect(() => {
    if (isPageSuspended() || beatKey === undefined || prefersReducedMotion()) { return; }
    const started = performance.now();
    let animationFrame = 0;
    const tick = (now: number) => {
      if (isPageSuspended()) { return; }
      const progress = Math.min(1, (now - started) / durationMs);
      setFrame({ beatKey, progress: progress * progress * (3 - 2 * progress) });
      if (progress < 1) { animationFrame = requestOwnedFrame(tick); }
    };
    animationFrame = requestOwnedFrame(tick);
    return () => cancelOwnedFrame(animationFrame);
  }, [beatKey, durationMs]);
  if (beatKey === undefined || prefersReducedMotion()) { return 1; }
  return frame?.beatKey === beatKey ? frame.progress : 0;
}
