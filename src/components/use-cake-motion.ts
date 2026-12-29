import { useLayoutEffect, useRef, useState } from "react";

import { activeNow, isPageSuspended } from "../lib/page-lifecycle";
import { cancelOwnedFrame, requestOwnedFrame } from "../lib/performance-debug";
import { prefersReducedMotion } from "../presentation/motion";
import { getRotationDelta } from "../presentation/plate-geometry";
import { STEP_TIMING } from "../presentation/timing";

function runPlayback(delayMs: number, durationMs: number, onProgress: (progress: number) => void): () => void {
  const started = activeNow();
  let frame = 0;
  const tick = () => {
    frame = 0;
    if (isPageSuspended()) { return; }
    const progress = Math.min(1, Math.max(0, (activeNow() - started - delayMs) / Math.max(1, durationMs)));
    onProgress(progress);
    if (progress < 1) { frame = requestOwnedFrame(tick); }
  };
  const visibility = () => {
    cancelOwnedFrame(frame);
    frame = 0;
    if (!isPageSuspended()) { frame = requestOwnedFrame(tick); }
  };
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pageshow", visibility);
  if (!isPageSuspended()) { frame = requestOwnedFrame(tick); }
  return () => {
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pageshow", visibility);
    cancelOwnedFrame(frame);
  };
}

/** Interpolate projected geometry, not the flattened SVG; resolve beats snap exactly. */
export function useCakeRotation(target: number, animate: boolean, durationMs: number = STEP_TIMING.rotateMs): number {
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
    return runPlayback(0, durationMs, (progress) => {
      const eased = progress * progress * (3 - 2 * progress);
      currentAngleRef.current = from + delta * eased;
      setAngle(currentAngleRef.current);
    });
  }, [target, animate, durationMs]);
  return animate ? angle : target;
}

function usePlaybackProgress(key: string | undefined, delayMs: number, durationMs: number): number {
  const [state, setState] = useState<Readonly<{ key: string; progress: number }> | null>(null);
  useLayoutEffect(() => {
    const activeKey = key;
    if (activeKey === undefined || prefersReducedMotion()) { return; }
    return runPlayback(delayMs, durationMs, (progress) => {
      setState({ key: activeKey, progress });
    });
  }, [key, delayMs, durationMs]);
  if (key === undefined || prefersReducedMotion()) { return 1; }
  return state?.key === key ? state.progress : 0;
}

export function useFlightProgress(durationMs: number, delayMs = 0): number {
  return usePlaybackProgress("flight", delayMs, durationMs);
}

/** A phase-keyed clock: new beats start at zero, never at the prior beat's progress. */
export function useSectorMotionProgress(beatKey: string | undefined, durationMs: number): number {
  return usePlaybackProgress(beatKey, 0, durationMs);
}
