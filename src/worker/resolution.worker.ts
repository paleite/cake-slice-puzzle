/// <reference lib="webworker" />
import { ResolutionScheduler, type ResolverCommand, type ResolverReply, type ResolverMetrics } from "./resolution-scheduler";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const scheduler = new ResolutionScheduler((message: ResolverReply) => scope.postMessage(message));
let timer: ReturnType<typeof setTimeout> | null = null;
let debug = false;
let slices = 0;
let executionMs = 0;

function flushMetrics(): void {
  if (!debug || slices === 0) return;
  const message: ResolverMetrics = { type: "metrics", slices, executionMs };
  scope.postMessage(message);
  slices = 0;
  executionMs = 0;
}

function scheduleWork(): void {
  if (timer !== null) return;
  timer = setTimeout(() => {
    timer = null;
    const started = performance.now();
    const more = scheduler.runSlice(256, () => performance.now() >= started + 4);
    if (debug) {
      slices++;
      executionMs += performance.now() - started;
    }
    if (more) scheduleWork();
    else flushMetrics();
  }, 0);
}

scope.addEventListener("message", (event: MessageEvent<ResolverCommand & { debug?: boolean }>) => {
  debug = event.data.debug === true;
  scheduler.dispatch(event.data);
  if (event.data.type === "cancel") {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    flushMetrics();
    return;
  }
  scheduleWork();
});
