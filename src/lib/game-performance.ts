import { useGameStore } from "../store/game-store";
import { diagnostics } from "./diagnostics";
import { isPageSuspended } from "./page-lifecycle";
import { recordBreadcrumb, recordCount, recordDuration, recordGauge, recordingId, recordPhase, startRecording, stopRecording, type WorkPhase } from "./performance-recorder";

type State = ReturnType<typeof useGameStore.getState>;
function phase(state: State): WorkPhase {
  if (isPageSuspended()) { return "hidden"; }
  if (state.pendingPlacement !== null) { return "resolving"; }
  if (state.presentation !== null) { return "presenting"; }
  if (state.placementQueue.length !== 0) { return "queued"; }
  return "idle";
}
function snapshot(state: State): void {
  recordGauge("game.queueLength", state.placementQueue.length);
  recordGauge("game.historyLength", state.history.length);
  recordGauge("game.occupiedSlots", state.game.slots.filter(slot => slot.plate !== null).length);
  recordGauge("game.trayLength", state.game.tray.length);
  recordGauge("game.presentationSteps", state.presentation?.steps.length ?? 0);
  recordGauge("game.pendingResolution", Number(state.pendingPlacement !== null));
}
function sampleHeap(): void {
  // Chromium-only estimate; not process memory or worker/GPU memory.
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
  if (memory !== undefined) {
    recordGauge("browser.estimatedUsedJSHeapBytes", memory.usedJSHeapSize);
    recordGauge("browser.estimatedTotalJSHeapBytes", memory.totalJSHeapSize);
  }
}
function browserSnapshot(event: string): void {
  recordBreadcrumb(event, {
    width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio,
    visibility: document.visibilityState,
  });
}
let cleanup: (() => void) | null = null;
let lastReport: string | null = null;

export function beginGamePerformance(): void {
  if (recordingId() !== null) { return; }
  lastReport = null;
  const initial = useGameStore.getState();
  const supportsLongTasks = typeof PerformanceObserver !== "undefined" && (PerformanceObserver as Partial<typeof PerformanceObserver>).supportedEntryTypes?.includes("longtask") === true;
  const id = startRecording({
    build: import.meta.url, renderer: diagnostics.renderer, profile: diagnostics.profile,
    graphics: diagnostics.graphics, speculation: diagnostics.speculationEnabled,
    noMotion: diagnostics.noMotion, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
    userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
    longTaskObserverSupported: supportsLongTasks,
    flightSprites: diagnostics.flightSprites,
    startedAt: new Date().toISOString(),
  }, phase(initial));
  snapshot(initial);
  sampleHeap();
  recordBreadcrumb("start", { score: initial.game.score, cakesCleared: initial.game.cakesCleared });
  const unsubscribe = useGameStore.subscribe((current, previous) => {
    recordPhase(phase(current));
    recordCount("store.transitions");
    snapshot(current);
    if (current.game !== previous.game) {
      sampleHeap();
      recordBreadcrumb("game.commit", {
      score: current.game.score, delta: current.game.score - previous.game.score,
      occupied: current.game.slots.filter(slot => slot.plate !== null).length,
      events: current.lastEvents.length, tray: current.game.tray.length,
      status: current.game.status,
      });
    }
    if (current.presentation !== previous.presentation) {recordBreadcrumb("presentation", {
      id: current.presentation?.id ?? null, phase: current.presentation?.phase ?? "complete",
      index: current.presentation?.index ?? null, steps: current.presentation?.steps.length ?? 0,
    });}
    if (current.pendingPlacement !== previous.pendingPlacement) {recordBreadcrumb("resolution", {
      target: current.pendingPlacement?.targetSlotId ?? null, pending: current.pendingPlacement !== null,
    });}
    if (current.placementQueue !== previous.placementQueue) {recordBreadcrumb("queue", {
      length: current.placementQueue.length, targets: current.placementQueue.map(command => command.targetSlotId).join(","),
    });}
    if (current.placementRejections !== previous.placementRejections && current.placementRejections.length > 0) {
      const rejection = current.placementRejections.at(-1);
      if (rejection !== undefined) { recordBreadcrumb("rejection", { target: rejection.command.targetSlotId, reason: rejection.reason }); }
    }
  });
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  function lifecycle(event: Event): void {
    recordPhase(phase(useGameStore.getState()));
    browserSnapshot(event.type);
  }
  document.addEventListener("visibilitychange", lifecycle, options);
  window.addEventListener("pagehide", lifecycle, options);
  window.addEventListener("pageshow", lifecycle, options);
  window.addEventListener("resize", () => { recordCount("window.resize"); browserSnapshot("resize"); }, options);
  const serviceWorker = (navigator as Partial<Navigator>).serviceWorker;
  serviceWorker?.addEventListener("controllerchange", () => recordBreadcrumb("serviceWorker.controllerchange", { state: serviceWorker.controller?.state ?? null }), options);
  window.addEventListener("error", event => recordBreadcrumb("error", { message: event.message }), options);
  window.addEventListener("unhandledrejection", () => recordBreadcrumb("unhandledrejection"), options);
  let observer: PerformanceObserver | null = null;
  function collect(entries: readonly PerformanceEntry[]): void {
    for (const entry of entries) { recordDuration("browser.longTask", entry.duration, id); }
  }
  if (supportsLongTasks) {
    try {
      observer = new PerformanceObserver(list => collect(list.getEntries()));
      observer.observe({ entryTypes: ["longtask"] });
    } catch { observer?.disconnect(); observer = null; recordBreadcrumb("longTask.unavailable"); }
  }
  cleanup = () => {
    if (observer !== null) { collect(observer.takeRecords()); observer.disconnect(); }
    unsubscribe();
    lifetime.abort();
  };
}

export function finishGamePerformance(): string | null {
  const current = useGameStore.getState();
  snapshot(current);
  sampleHeap();
  recordBreadcrumb("stop", { score: current.game.score, pending: current.pendingPlacement !== null, queue: current.placementQueue.length, presenting: current.presentation !== null });
  cleanup?.();
  cleanup = null;
  lastReport = stopRecording();
  return lastReport;
}
export function lastPerformanceReport(): string | null { return lastReport; }
export function releasePerformanceReport(report: string): void { if (lastReport === report) {lastReport = null;} }

/** Call directly from the toggle's user gesture, before awaiting anything.
 * No rendered report. Retain the report for a retry if permission is denied. */
export async function copyPerformanceReport(report: string): Promise<void> {
  const clipboard = (navigator as { clipboard?: Partial<Clipboard> }).clipboard;
  if (clipboard?.writeText !== undefined) {
    await clipboard.writeText(report);
    return;
  }
  // Old browsers without Clipboard API: temporary offscreen selection only.
  const input = document.createElement("textarea");
  input.value = report;
  input.style.cssText = "position:fixed;left:-10000px;top:0;opacity:0;";
  document.body.append(input);
  try {
    input.select();
    if (!document.execCommand("copy")) { throw new Error("Clipboard unavailable"); }
  } finally { input.remove(); }
}
