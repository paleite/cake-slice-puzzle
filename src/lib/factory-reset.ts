/** Native modal confirmation blocks other interaction in this document and
 * safely defaults to cancellation if the browser suppresses the dialog. */
export function requestFactoryReset(reset: () => boolean): boolean {
  if (!window.confirm("Factory reset? All current game progress, high scores and saved settings will be permanently deleted. This cannot be undone. Close any other tabs of this game before resetting.")) { return false; }
  if (!reset()) {
    window.alert("Factory reset could not delete all saved data. Some data may already have been deleted. Close any other game tabs and try again.");
    return false;
  }
  // Diagnostics are read once per page load; reset the URL and the entire JS session.
  // Keep the installed service worker and offline application assets intact.
  window.location.replace(import.meta.env.BASE_URL);
  return true;
}
