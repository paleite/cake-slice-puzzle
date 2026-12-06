/// <reference lib="webworker" />
import { ResolutionScheduler, type ResolverCommand, type ResolverMetrics,type ResolverReply } from "./resolution-scheduler";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const scheduler = new ResolutionScheduler((message: ResolverReply) => scope.postMessage(message));
let timer: ReturnType<typeof setTimeout> | null = null;
let recordingId: number | null = null;
let requestId: number | null = null;
let slices = 0;
let executionMs = 0;
let maxSliceMs = 0;

function flushMetrics(complete: boolean): void {
  if (recordingId === null || slices === 0) { return; }
  const search = scheduler.takeMetrics();
  if (search === null) { return; }
  const message: ResolverMetrics = { type: "metrics", recordingId, requestId, slices, executionMs, maxSliceMs, search, cache: scheduler.stats, complete };
  scope.postMessage(message);
  slices = 0;
  executionMs = 0;
  maxSliceMs = 0;
}

function scheduleWork(): void {
  if (timer !== null) { return; }
  timer = setTimeout(() => {
    timer = null;
    const started = performance.now();
    const more = scheduler.runSlice(256, () => performance.now() >= started + 4);
    if (recordingId !== null) {
      const elapsed = performance.now() - started;
      slices++;
      executionMs += elapsed;
      maxSliceMs = Math.max(maxSliceMs, elapsed);
      // Batch only during existing work; no extra timers or per-state messages.
      if (!more || slices >= 64) { flushMetrics(!more); }
    }
    if (more) { scheduleWork(); }
  }, 0);
}

scope.addEventListener("message", (event: MessageEvent<ResolverCommand & { recordingId?: number }>) => {
  flushMetrics(false);
  recordingId = event.data.recordingId ?? null;
  requestId = event.data.type === "resolve" ? event.data.id : null;
  scheduler.setMetricsEnabled(recordingId !== null);
  scheduler.dispatch(event.data);
  if (event.data.type === "cancel") {
    if (timer !== null) { clearTimeout(timer); }
    timer = null;
    return;
  }
  scheduleWork();
});
