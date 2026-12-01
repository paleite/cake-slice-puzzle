// Page lifetime is separate from logical game state. No polling.
let pageHidden = false;
export function isPageSuspended(): boolean {
  return pageHidden || (typeof document !== "undefined" && document.hidden);
}
export function setPageHidden(hidden: boolean): void {
  pageHidden = hidden;
}
