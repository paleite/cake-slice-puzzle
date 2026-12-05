import { resolvePlacement } from "../game/placement";
import type { ResolutionRequest } from "../game/resolution-request";
import { planResolution } from "../game/resolver";
import { type GeneratedTray,generateSurvivableTray } from "../game/survivable-generator";
import type { GameState } from "../game/types";
import { diagnostics } from "../lib/diagnostics";
import { debugCount, debugIssue } from "../lib/performance-debug";
import { beginMeasure, endMeasure, recordBreadcrumb, recordCount, recordGauge, recordingId } from "../lib/performance-recorder";
import { type CachedPlan, ResolutionScheduler, type ResolverCommand, type ResolverMetrics,type ResolverReply } from "./resolution-scheduler";

type Pending = {
  id: number;
  request: ResolutionRequest;
  complete: (candidates: CachedPlan, refill?: GeneratedTray) => void;
};

export type ResolverClient = {
  schedule: (game: GameState, selectedPlateId: string | null) => void;
  resolve: (request: ResolutionRequest, complete: Pending["complete"]) => void;
  cancel: () => void;
  suspend: () => void;
  resume: () => void;
  dispose: () => void;
};

/** One demand-owned worker, with generation guards for queued replies. Hidden
 * pages terminate the worker and keep only the immutable pending actual move. */
export function createResolverClient(
  createWorker: () => Worker = () => new Worker(new URL("./resolution.worker.ts", import.meta.url), { type: "module" }),
  speculationEnabled = diagnostics.speculationEnabled,
): ResolverClient {
  let worker: Worker | null = null;
  let pending: Pending | null = null;
  let nextId = 0;
  let generation = 0;
  let unavailable = false;
  let suspended = false;
  let disposed = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackScheduler: ResolutionScheduler | null = null;

  function stopTransport(): void {
    generation++;
    if (worker !== null) {
      worker.terminate();
      worker = null;
      debugCount("worker.terminated");
    }
    if (fallbackTimer !== null) { clearTimeout(fallbackTimer); }
    fallbackTimer = null;
    fallbackScheduler = null;
  }

  function deliver(reply: ResolverReply): void {
    const current = pending;
    if (suspended || disposed || current === null || reply.id !== current.id) {
      debugCount("worker.staleRepliesIgnored");
      return;
    }
    pending = null;
    debugCount("resolve.completed");
    if (reply.refill === undefined) { current.complete(reply.candidates); }
    else { current.complete(reply.candidates, reply.refill); }
  }

  function fallback(): void {
    const current = pending;
    if (current === null || suspended || disposed || fallbackScheduler !== null) { return; }
    debugCount("resolve.fallback");
    // Pure Node callers retain synchronous semantics. In a browser the same
    // scheduler yields between quanta, and can be cancelled or suspended.
    if (typeof document === "undefined") {
      const { startState, targetSlotId } = current.request;
      const candidates = planResolution(startState, targetSlotId).candidates;
      const state = startState.tray.length === 0 ? resolvePlacement(startState, targetSlotId, candidates).state : null;
      const refill = state?.status === "playing" ? generateSurvivableTray(state).generated : undefined;
      deliver({ type: "resolved", id: current.id, candidates, ...(refill === undefined ? {} : { refill }) });
      return;
    }
    const owner = generation;
    const scheduler = new ResolutionScheduler(deliver);
    fallbackScheduler = scheduler;
    scheduler.dispatch({ type: "resolve", id: current.id, request: current.request });
    const fallbackRecordingId = recordingId();
    scheduler.setMetricsEnabled(fallbackRecordingId !== null);
    const run = () => {
      fallbackTimer = null;
      if (suspended || disposed || owner !== generation || fallbackScheduler !== scheduler) { return; }
      const started = performance.now();
      const more = scheduler.runSlice(256, () => performance.now() >= started + 4);
      debugCount("fallback.slices");
      const elapsed = performance.now() - started;
      debugCount("fallback.executionMs", elapsed);
      if (fallbackRecordingId !== null && recordingId() === fallbackRecordingId) {
        const metrics = scheduler.takeMetrics();
        if (metrics !== null) {
          for (const [name, value] of Object.entries(metrics)) {
            if (name === "peakVisitedStates") { recordGauge("fallback." + name, value); }
            else { recordCount("fallback." + name, value); }
          }
        }
      }
      if (owner !== generation || fallbackScheduler !== scheduler) { return; }
      if (more) { fallbackTimer = setTimeout(run, 0); }
      else { fallbackScheduler = null; }
    };
    fallbackTimer = setTimeout(run, 0);
  }

  function fail(owner: number): void {
    if (owner !== generation || disposed || suspended) { return; }
    unavailable = true;
    debugIssue("WORKER_FAILURE", "Resolution worker failed; using exact cooperative fallback.");
    stopTransport();
    fallback();
  }

  function send(command: ResolverCommand): boolean {
    if (unavailable || suspended || disposed || typeof Worker === "undefined") { return false; }
    try {
      if (worker === null) {
        const owner = ++generation;
        worker = createWorker();
        debugCount("worker.started");
        worker.addEventListener("message", (event: MessageEvent<ResolverReply | ResolverMetrics>) => {
          if (owner !== generation || suspended || disposed) { return; }
          if (event.data.type === "metrics") {
            const metrics = event.data;
            if (recordingId() !== metrics.recordingId) { return; }
            recordCount("worker.slices", metrics.slices, metrics.recordingId, "worker");
            recordCount("worker.executionMs", metrics.executionMs, metrics.recordingId, "worker");
            recordGauge("worker.maxSliceMs", metrics.maxSliceMs, metrics.recordingId, "worker");
            for (const [name, value] of Object.entries(metrics.search)) {
              if (name === "peakVisitedStates") { recordGauge("worker." + name, value, metrics.recordingId, "worker"); }
              else { recordCount("worker." + name, value, metrics.recordingId, "worker"); }
            }
            for (const [name, value] of Object.entries(metrics.cache)) { recordGauge("worker.cache." + name, value, metrics.recordingId, "worker"); }
            recordBreadcrumb("worker.batch", { requestId: metrics.requestId, slices: metrics.slices, executionMs: Math.round(metrics.executionMs * 1000) / 1000, planIterations: metrics.search.planIterations, refillIterations: metrics.search.refillIterations, planMs: Math.round(metrics.search.planElapsedMs * 1000) / 1000, refillMs: Math.round(metrics.search.refillElapsedMs * 1000) / 1000, peakVisited: metrics.search.peakVisitedStates, complete: metrics.complete });
            return;
          }
          // Worker messages cross a runtime boundary; the static reply union is not a runtime validator.
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Retain the unknown-discriminant guard; revalidate if a runtime protocol parser is introduced.
          if (event.data.type === "resolved") { deliver(event.data); }
        });
        worker.addEventListener("error", () => fail(owner));
        worker.addEventListener("messageerror", () => fail(owner));
      }
      const id = recordingId();
      const span = beginMeasure();
      worker.postMessage(id === null ? command : { ...command, recordingId: id });
      endMeasure("worker.postMessage", span);
      debugCount(command.type === "schedule" ? "speculation.scheduled" : "worker.commands");
      return true;
    } catch {
      fail(generation);
      return false;
    }
  }

  function startPending(): void {
    if (pending === null || suspended || disposed) { return; }
    if (!send({ type: "resolve", id: pending.id, request: pending.request })) { fallback(); }
  }

  return {
    schedule(game, selectedPlateId) {
      if (!speculationEnabled || suspended || disposed) { return; }
      send({ type: "schedule", game, selectedPlateId });
    },
    resolve(request, complete) {
      if (disposed) { return; }
      if (pending !== null) { stopTransport(); }
      pending = { id: ++nextId, request, complete };
      debugCount("resolve.requested");
      startPending();
    },
    cancel() {
      if (pending !== null) { debugCount("resolve.cancelled"); }
      pending = null;
      stopTransport();
    },
    suspend() {
      if (suspended || disposed) { return; }
      suspended = true;
      debugCount("lifecycle.suspended");
      stopTransport();
    },
    resume() {
      if (!suspended || disposed) { return; }
      suspended = false;
      debugCount("lifecycle.resumed");
      startPending();
    },
    dispose() {
      if (disposed) { return; }
      disposed = true;
      pending = null;
      stopTransport();
    },
  };
}
