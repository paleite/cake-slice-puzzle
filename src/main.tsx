import { mountDiagnosticLauncher } from "./lib/diagnostic-launcher";
import { diagnostics } from "./lib/diagnostics";

const query = new URLSearchParams(window.location.search);
if (diagnostics.debug) {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  console.log("[cake:sw] document", {
    url: location.href,
    navigationType: navigation?.type ?? "unknown",
    timeOrigin: performance.timeOrigin,
    registrationDisabled: diagnostics.noServiceWorker,
  });
}
if (query.get("diagnostics") === "1") {
  mountDiagnosticLauncher();
} else if (diagnostics.minimal) {
  document.body.style.cssText = "margin:0;background:#fff;color:#111;font:18px system-ui;";
  const root = document.getElementById("root");
  if (root !== null) { root.textContent = "Plain HTML test. No game code is loaded."; }
} else {
  void import("./bootstrap").catch((error: unknown) => {
    const root = document.getElementById("root");
    if (root !== null) { root.textContent = `Game startup failed: ${String(error)}`; }
  });
}
