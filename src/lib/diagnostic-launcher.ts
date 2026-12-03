/** Two complete playable configurations. Historical URL flags still parse,
 * but the player is no longer asked to isolate subsystems. */
export function mountDiagnosticLauncher(): void {
  document.body.style.cssText = "margin:0;background:#fff7ed;color:#3d2926;font:16px/1.5 system-ui;";
  const root = document.getElementById("root");
  if (root === null) return;
  root.style.cssText = "max-width:28rem;margin:auto;padding:20px;box-sizing:border-box;";
  const heading = document.createElement("h1");
  heading.textContent = "Rendering options";
  const description = document.createElement("p");
  description.textContent = "Play normally. If the screen flickers or goes black, try the previous renderer. Both use the same saved game and high score.";
  root.append(heading, description);
  for (const [label, search] of [
    ["Play — new rendering", ""],
    ["Play — previous rendering", "?profile=legacy"],
    ["Performance debug (optional)", "?debug=1"],
  ] as const) {
    const link = document.createElement("a");
    const destination = new URL(window.location.href);
    destination.search = search;
    if (new URLSearchParams(window.location.search).get("debug") === "1") destination.searchParams.set("debug", "1");
    destination.hash = "";
    link.href = destination.href;
    link.textContent = label;
    link.style.cssText = "display:block;padding:12px;margin:10px 0;background:white;border:1px solid #e6bca9;border-radius:12px;color:#653d2c;";
    root.append(link);
  }
  const report = document.createElement("textarea");
  report.readOnly = true;
  report.rows = 7;
  report.setAttribute("aria-label", "Last performance report");
  report.style.cssText = "width:100%;box-sizing:border-box;font:12px monospace;";
  function restore() {
    try { report.value = sessionStorage.getItem("cake-performance-report:v1") ?? ""; } catch { /* Optional local report. */ }
    report.hidden = report.value === "";
  }
  root.append(report);
  restore();
  window.addEventListener("pageshow", restore);
}
