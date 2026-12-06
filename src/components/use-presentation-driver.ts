import { useEffect } from "react";

import { isPageSuspended } from "../lib/page-lifecycle";
import { debugCount } from "../lib/performance-debug";
import { getBeatDurationMs } from "../presentation/timing";
import { useGameStore } from "../store/game-store";

/**
 * The only owner of presentation time. Components render the step the store
 * exposes; this driver advances it and the store fires the next phase.
 */
export function usePresentationDriver(): void {
  const presentation = useGameStore((state) => state.presentation);
  const finishPresentationStep = useGameStore((state) => state.finishPresentationStep);

  useEffect(() => {
    if (presentation === null || isPageSuspended()) { return; }
    const duration = getBeatDurationMs(presentation);
    const remaining = presentation.phase === "activate" && presentation.activationStartedAt !== undefined
      ? duration - (performance.now() - presentation.activationStartedAt) : duration;
    debugCount("presentation.timersStarted");
    const timer = window.setTimeout(() => {
      if (isPageSuspended() || useGameStore.getState().presentation !== presentation) { return; }
      debugCount("presentation.timersFired");
      finishPresentationStep();
    }, Math.max(1, remaining));
    return () => window.clearTimeout(timer);
  }, [presentation, finishPresentationStep]);
}
