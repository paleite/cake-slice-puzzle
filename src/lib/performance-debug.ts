import { diagnostics } from "./diagnostics";
import { beginMeasure, endMeasure, recordBreadcrumb, recordCount, recordGauge, recordingId } from "./performance-recorder";

/** Existing owned-work counters feed the active session only. URL debug keeps
 * concise console errors, never a live DOM dashboard or persisted report. */
export function debugCount(name: string, amount = 1): void {
  recordCount(name, amount);
}
const consoleIssues = new Set<string>();
export function debugIssue(code: string, detail: string): void {
  if (recordingId() !== null) {
    recordCount("issue." + code);
    recordBreadcrumb("issue", { code, detail });
  }
  if (diagnostics.debug && !consoleIssues.has(code) && consoleIssues.size < 100) {
    consoleIssues.add(code);
    console.warn("[cake:performance]", code, detail);
  }
}

const pendingFrames = new Map<number, number>();
export function requestOwnedFrame(callback: FrameRequestCallback): number {
  const id = recordingId();
  if (id === null) { return requestAnimationFrame(callback); }
  const handle = requestAnimationFrame(now => {
    pendingFrames.delete(handle);
    recordCount("raf.executed", 1, id);
    const span = beginMeasure();
    try { callback(now); }
    finally { endMeasure("raf.callback", span); }
  });
  if (pendingFrames.size < 256) {
    pendingFrames.set(handle, id);
    recordGauge("raf.trackedPending", pendingFrames.size, id);
  } else { recordCount("raf.trackingOverflow", 1, id); }
  recordCount("raf.requested", 1, id);
  return handle;
}
export function cancelOwnedFrame(handle: number): void {
  const id = pendingFrames.get(handle);
  if (id !== undefined) {
    pendingFrames.delete(handle);
    recordCount("raf.cancelled", 1, id);
  }
  cancelAnimationFrame(handle);
}
