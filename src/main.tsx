import { diagnostics } from "./lib/diagnostics";
import { DIAGNOSTIC_MODES, getDiagnosticMode } from "./lib/diagnostic-modes";
import { mountDiagnosticLauncher } from "./lib/diagnostic-launcher";

// Deliberately outside the React root and its CSS. Navigation starts a fresh
// document: diagnostics are read once, not hot-swapped into live resources.
const mode = getDiagnosticMode(window.location.search);
const query = new URLSearchParams(window.location.search);
const launcher = query.get("diagnostics") === "1";
const custom = query.get("diagnosticTest") === "1";
if (!launcher && (mode !== null || custom)) {
  const panel = document.createElement("nav");
  panel.id = "diagnostic-cycler";
  panel.setAttribute("aria-label", "Rendering diagnostics");
  panel.style.cssText = "position:absolute;top:0;left:0;right:0;z-index:2147483647;background:white;color:black;font:14px system-ui;padding:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
  const label = document.createElement("strong");
  label.textContent = mode === null ? "Custom diagnostic" : `${mode + 1}/${DIAGNOSTIC_MODES.length} · ${DIAGNOSTIC_MODES[mode].name}`;
  if (mode !== null) label.title = DIAGNOSTIC_MODES[mode].description;
  panel.append(label);
  const link = (text: string, index: number | null) => {
    const anchor = document.createElement("a");
    const destination = new URL(window.location.href);
    destination.search = index === null ? "" : `?diagnostic=${index}`;
    destination.hash = "";
    anchor.href = destination.href;
    anchor.textContent = text;
    anchor.style.cssText = "color:#003a88;padding:6px;display:inline-block;";
    return anchor;
  };
  if (mode !== null) panel.append(link("Previous", (mode + DIAGNOSTIC_MODES.length - 1) % DIAGNOSTIC_MODES.length), link("Next", (mode + 1) % DIAGNOSTIC_MODES.length));
  const matrix = link("Matrix", null);
  matrix.href = "?diagnostics=1";
  panel.append(matrix, link("Exit", null));
  document.body.append(panel);
}
if (launcher) {
  mountDiagnosticLauncher();
} else if (diagnostics.minimal) {
  document.body.style.cssText = "margin:0;background:#fff;color:#111;font:18px system-ui;";
  const root = document.getElementById("root");
  if (root !== null) {
    root.style.cssText = "padding:90px 16px 16px;";
    root.textContent = "Plain HTML test. If this stays visible, tap Next. No game code is loaded.";
  }
} else {
  void import("./bootstrap").catch((error: unknown) => {
    const root = document.getElementById("root");
    if (root !== null) root.textContent = `Game startup failed: ${String(error)}`;
  });
}
