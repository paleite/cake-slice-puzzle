/// <reference lib="webworker" />
import { ResolutionScheduler, type ResolverCommand, type ResolverReply } from "./resolution-scheduler";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const scheduler = new ResolutionScheduler((message: ResolverReply) => scope.postMessage(message));
let scheduled = false;

function scheduleWork(): void {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    const deadline = performance.now() + 4;
    if (scheduler.runSlice(256, () => performance.now() >= deadline)) scheduleWork();
  }, 0);
}

scope.addEventListener("message", (event: MessageEvent<ResolverCommand>) => {
  scheduler.dispatch(event.data);
  scheduleWork();
});
