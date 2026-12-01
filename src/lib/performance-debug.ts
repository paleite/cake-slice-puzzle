import { diagnostics } from "./diagnostics";

export const DEBUG_REPORT_KEY = "cake-performance-report:v1";
type DebugEvent = { code: string; detail: string; count: number; timeMs: number };
const counters: Record<string, number> = Object.create(null) as Record<string, number>;
const events = new Map<string, DebugEvent>();
const listeners = new Set<() => void>();
const pendingFrames = new Set<number>();

export function debugCount(name: string, amount = 1): void {
  if (diagnostics.debug) counters[name] = (counters[name] ?? 0) + amount;
}

export function debugCounters(): Readonly<Record<string, number>> { return { ...counters }; }
export function debugReport(): string {
  return JSON.stringify({
    schemaVersion: 1,
    buildModule: import.meta.url,
    configuration: diagnostics,
    location: typeof location === "undefined" ? "" : location.pathname + location.search,
    visibility: typeof document === "undefined" ? "unknown" : document.visibilityState,
    elapsedMs: Math.round(performance.now()),
    pendingOwnedFrames: pendingFrames.size,
    counters: debugCounters(),
    events: [...events.values()],
  }, null, 2);
}

export function saveDebugReport(): string {
  const report = debugReport();
  if (diagnostics.debug) {
    try { sessionStorage.setItem(DEBUG_REPORT_KEY, report); } catch { /* Optional local export. */ }
  }
  return report;
}

export function debugIssue(code: string, detail: string): void {
  if (!diagnostics.debug) return;
  const previous = events.get(code);
  const event = { code, detail: detail.slice(0, 300), count: (previous?.count ?? 0) + 1, timeMs: Math.round(performance.now()) };
  if (previous === undefined && events.size >= 100) {
    const oldest = events.keys().next().value;
    if (oldest !== undefined) events.delete(oldest);
  }
  events.set(code, event);
  // One notification per distinct code; repeated occurrences are counted in snapshots.
  if (previous === undefined) {
    saveDebugReport();
    for (const listener of listeners) listener();
  }
}

export function subscribeDebugIssues(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function debugEvents(): readonly DebugEvent[] { return [...events.values()]; }

export function requestOwnedFrame(callback: FrameRequestCallback): number {
  if (!diagnostics.debug) return requestAnimationFrame(callback);
  const handle = requestAnimationFrame(now => {
    pendingFrames.delete(handle);
    debugCount("raf.executed");
    callback(now);
  });
  pendingFrames.add(handle);
  debugCount("raf.requested");
  return handle;
}
export function cancelOwnedFrame(handle: number): void {
  if (diagnostics.debug && pendingFrames.delete(handle)) debugCount("raf.cancelled");
  cancelAnimationFrame(handle);
}
