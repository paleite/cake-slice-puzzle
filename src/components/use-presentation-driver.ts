import { useEffect } from "react";

import { activeNow, isPageSuspended } from "../lib/page-lifecycle";
import { debugCount } from "../lib/performance-debug";
import { getBeatDurationMs } from "../presentation/timing";
import { useGameStore } from "../store/game-store";

/**
 * The only owner of presentation time. Components render the step the store
 * exposes; this driver advances it and the store fires the next phase.
 * Hidden time pauses the active clock, so visibility resumes the same beat.
 */
export function usePresentationDriver(): void {
  const presentation = useGameStore((state) => state.presentation);
  const finishPresentationStep = useGameStore((state) => state.finishPresentationStep);

  useEffect(() => {
    if (presentation === null) { return; }
    let timer: number | null = null;

    const clear = () => {
      if (timer !== null) { window.clearTimeout(timer); timer = null; }
    };
    const schedule = () => {
      clear();
      const current = useGameStore.getState().presentation;
      if (current === null || isPageSuspended()) { return; }
      const duration = getBeatDurationMs(current);
      const startedAt = current.phaseStartedAt
        ?? (current.phase === "activate" ? current.activationStartedAt : undefined)
        ?? activeNow();
      const remaining = duration - (activeNow() - startedAt);
      debugCount("presentation.timersStarted");
      timer = window.setTimeout(() => {
        timer = null;
        const latest = useGameStore.getState().presentation;
        if (latest === null || latest.id !== current.id || isPageSuspended()) { return; }
        debugCount("presentation.timersFired");
        finishPresentationStep();
      }, Math.max(1, remaining));
    };
    const visibility = () => {
      if (isPageSuspended()) { clear(); }
      else { schedule(); }
    };

    schedule();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    window.addEventListener("pageshow", visibility);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", visibility);
      window.removeEventListener("pageshow", visibility);
    };
  }, [presentation, finishPresentationStep]);
}
