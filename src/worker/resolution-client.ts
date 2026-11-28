import { diagnostics } from "../lib/diagnostics";
import { resolvePlacement } from "../game/placement";
import { generateSurvivableTray, type GeneratedTray } from "../game/survivable-generator";
import { planResolution } from "../game/resolver";
import type { ResolutionRequest } from "../game/resolution-request";
import type { GameState } from "../game/types";
import type { CachedPlan, ResolverCommand, ResolverReply } from "./resolution-scheduler";

type Pending = {
  id: number;
  request: ResolutionRequest;
  complete: (candidates: CachedPlan, refill?: GeneratedTray) => void;
};

export type ResolverClient = {
  schedule: (game: GameState, selectedPlateId: string | null) => void;
  resolve: (request: ResolutionRequest, complete: Pending["complete"]) => void;
  cancel: () => void;
  dispose: () => void;
};

/** One browser-owned worker. The synchronous fallback preserves exact
 * gameplay if workers are unavailable or fail to start (also used in Node). */
export function createResolverClient(
  createWorker: () => Worker = () => new Worker(new URL("./resolution.worker.ts", import.meta.url), { type: "module" }),
  speculationEnabled = diagnostics.speculationEnabled,
): ResolverClient {
  let worker: Worker | null = null;
  let pending: Pending | null = null;
  let nextId = 0;
  let unavailable = false;

  function fallback(): void {
    const current = pending;
    pending = null;
    if (current !== null) {
      const { startState, targetSlotId } = current.request;
      const candidates = planResolution(startState, targetSlotId).candidates;
      if (startState.tray.length === 0) {
        const { state } = resolvePlacement(startState, targetSlotId, candidates);
        if (state.status === "playing") {
          current.complete(candidates, generateSurvivableTray(state).generated);
          return;
        }
      }
      current.complete(candidates);
    }
  }

  function fail(): void {
    unavailable = true;
    worker?.terminate();
    worker = null;
    fallback();
  }

  function send(command: ResolverCommand): boolean {
    if (unavailable) return false;
    try {
      if (worker === null) {
        worker = createWorker();
        worker.addEventListener("message", (event: MessageEvent<ResolverReply>) => {
          const current = pending;
          if (current === null || event.data.type !== "resolved" || event.data.id !== current.id) return;
          pending = null;
          if (event.data.refill === undefined) current.complete(event.data.candidates);
          else current.complete(event.data.candidates, event.data.refill);
        });
        worker.addEventListener("error", fail);
        worker.addEventListener("messageerror", fail);
      }
      worker.postMessage(command);
      return true;
    } catch {
      fail();
      return false;
    }
  }

  return {
    schedule(game, selectedPlateId) {
      if (!speculationEnabled || typeof Worker === "undefined") return;
      send({ type: "schedule", game, selectedPlateId });
    },
    resolve(request, complete) {
      pending = { id: ++nextId, request, complete };
      if (typeof Worker === "undefined" || !send({ type: "resolve", id: nextId, request })) fallback();
    },
    cancel() {
      pending = null;
      if (worker !== null) send({ type: "cancel" });
    },
    dispose() {
      pending = null;
      unavailable = true;
      worker?.terminate();
      worker = null;
    },
  };
}
