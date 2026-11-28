import { useLayoutEffect, useRef, useState } from "react";
import { getRotationDelta } from "../presentation/plate-geometry";
import { prefersReducedMotion } from "../presentation/motion";
import { STEP_TIMING } from "../presentation/timing";

/** Interpolate projected geometry, not the flattened SVG; resolve beats snap exactly. */
export function useCakeRotation(target: number, animate: boolean): number {
  const [angle, setAngle] = useState(target);
  const currentAngleRef = useRef(target);
  useLayoutEffect(() => {
    const from = currentAngleRef.current;
    const delta = getRotationDelta(from, target);
    if (!animate || prefersReducedMotion() || Math.abs(delta) < 0.001) {
      currentAngleRef.current = target;
      setAngle(target);
      return;
    }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / STEP_TIMING.rotateMs);
      const eased = progress * progress * (3 - 2 * progress);
      currentAngleRef.current = from + delta * eased;
      setAngle(currentAngleRef.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animate]);
  return animate ? angle : target;
}

export function useFlightProgress(durationMs: number): number {
  const [progress, setProgress] = useState(0);
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(1, (now - started) / durationMs);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [durationMs]);
  return prefersReducedMotion() ? 1 : progress;
}

/** A phase-keyed clock: new beats start at zero, never at the prior beat's progress. */
export function useSectorMotionProgress(beatKey: string | undefined, durationMs: number): number {
  const [frame, setFrame] = useState<{ beatKey: string; progress: number } | null>(null);
  useLayoutEffect(() => {
    if (beatKey === undefined || prefersReducedMotion()) return;
    const started = performance.now();
    let animationFrame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / durationMs);
      setFrame({ beatKey, progress: progress * progress * (3 - 2 * progress) });
      if (progress < 1) animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrame);
  }, [beatKey, durationMs]);
  if (beatKey === undefined || prefersReducedMotion()) return 1;
  return frame?.beatKey === beatKey ? frame.progress : 0;
}
