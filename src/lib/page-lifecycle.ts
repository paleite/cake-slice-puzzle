// Page lifetime is separate from logical game state. No polling.
let pageHidden = false;
let hiddenAt: number | null = null;
let pausedMs = 0;

function monotonicNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

export function isPageSuspended(): boolean {
  return pageHidden || (typeof document !== "undefined" && document.hidden);
}

/** Monotonic active time: hidden time is excluded so animations and
 * presentation timers resume exactly where they stopped. */
export function activeNow(): number {
  const end = pageHidden && hiddenAt !== null ? hiddenAt : monotonicNow();
  return end - pausedMs;
}

export function setPageHidden(hidden: boolean): void {
  if (hidden === pageHidden) { return; }
  if (hidden) {
    pageHidden = true;
    hiddenAt = monotonicNow();
  } else {
    if (hiddenAt !== null) { pausedMs += monotonicNow() - hiddenAt; }
    hiddenAt = null;
    pageHidden = false;
  }
  if (typeof document !== "undefined") {
    if (pageHidden) { document.documentElement.dataset.pageSuspended = "true"; }
    else { delete document.documentElement.dataset.pageSuspended; }
  }
}
