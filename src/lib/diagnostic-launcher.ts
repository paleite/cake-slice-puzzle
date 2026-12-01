import { DIAGNOSTIC_MODES } from "./diagnostic-modes";

const quiet = "noBackground=1&noViewportSync=1&noServiceWorker=1&noSpeculation=1&noMotion=1&graphics=compatible&noGradients=1&noPatterns=1&noShadows=1";
const customFlags = [
  ["noBackground", "Both backgrounds"],
  ["noCountertop", "Countertop SVG only"],
  ["noOverlay", "Fixed repeating SVG overlay only"],
  ["noShadows", "CSS box and text shadows"],
  ["noTray", "Tray artwork and selection"],
  ["noHud", "Score and controls"],
  ["noBoard", "Board artwork and hit targets"],
  ["noViewportSync", "JavaScript viewport sizing"],
  ["noServiceWorker", "Service worker registration and auto-reload"],
  ["noSpeculation", "Speculative worker jobs (not actual resolution)"],
  ["noMotion", "Animations and transitions"],
  ["noGradients", "SVG gradients"],
  ["noPatterns", "SVG crumb patterns"],
  ["pixelRatio", "Pixi framebuffer above 1x"],
  ["minimal", "All game code and CSS"],
] as const;

const extraTests = [
  ["A", "No countertop", "noCountertop=1"],
  ["B", "No fixed overlay", "noOverlay=1"],
  ["C", "No CSS shadows", "noShadows=1"],
  ["D", "No graphics filters", "graphics=compatible"],
  ["E", "No motion", "noMotion=1"],
  ["F", "Legacy speculation (comparison)", "speculation=1"],
  ["G", "No SVG gradients", "noGradients=1"],
  ["H", "No SVG patterns", "noPatterns=1"],
  ["I", "Split SVG board", "renderer=split"],
  ["J", "Quiet SVG (playable)", quiet],
  ["O", "Quiet shell baseline", quiet + "&noBoard=1&noHud=1&noTray=1"],
  ["K", "Quiet shell + HUD", quiet + "&noBoard=1&noTray=1"],
  ["L", "Quiet shell + tray", quiet + "&noBoard=1&noHud=1"],
  ["M", "Quiet shell + SVG board", quiet + "&noHud=1&noTray=1"],
  ["N", "Quiet shell + Pixi board", quiet + "&noHud=1&noTray=1&renderer=pixi&pixelRatio=1"],
] as const;
const statuses = ["Untested", "Stable", "Flickers", "Black", "Partial", "Startup error"] as const;
const storageKey = "cake-render-diagnostic-report:v1";

function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text?: string): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function testUrl(flags: string): string {
  const destination = new URL(window.location.href);
  destination.search = new URLSearchParams(flags).toString();
  destination.hash = "";
  return destination.href;
}

function readResults(): Map<string, string> {
  const results = new Map<string, string>();
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(raw)) {
      for (const entry of raw as unknown[]) {
        if (Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string") results.set(entry[0], entry[1]);
      }
    }
  } catch { /* Storage may be blocked. Keep this page usable. */ }
  return results;
}

/** Standalone DOM launcher: no React root, app CSS, renderer, or game state. */
export function mountDiagnosticLauncher(): void {
  document.body.style.cssText = "margin:0;background:white;color:#111;font:16px/1.45 system-ui;";
  const root = document.getElementById("root");
  if (root === null) return;
  root.style.cssText = "max-width:42rem;margin:auto;padding:16px;box-sizing:border-box;";
  const results = readResults();
  const report = element("textarea");
  report.readOnly = true;
  report.rows = 9;
  report.style.cssText = "display:block;width:100%;box-sizing:border-box;font:14px monospace;";
  report.setAttribute("aria-label", "Diagnostic report");
  const updateReport = () => {
    report.value = [...results].filter(([, status]) => status !== "Untested").map(([name, status]) => name + ": " + status).join("\n");
    try { sessionStorage.setItem(storageKey, JSON.stringify([...results])); } catch { /* Manual copy still works. */ }
  };
  const resultSelect = (name: string, key: () => string) => {
    const select = element("select");
    select.setAttribute("aria-label", "Result: " + name);
    select.style.cssText = "font:inherit;min-height:40px;max-width:100%;";
    for (const status of statuses) {
      const option = element("option", status);
      option.value = status;
      select.append(option);
    }
    const refresh = () => { select.value = results.get(key()) ?? "Untested"; };
    select.addEventListener("change", () => {
      results.set(key(), select.value);
      updateReport();
    });
    refresh();
    return { select, refresh };
  };

  root.append(element("h1", "Rendering diagnostics"));
  const exit = element("a", "Return to normal game");
  exit.href = testUrl("");
  root.append(exit, element("p", "Open a test, observe it for a few seconds, then use your browser's Back button to return even if the game turns black. Record the result here. Test one change at a time first. No saved game or high score is cleared."));

  const table = element("div");
  table.style.cssText = "display:grid;gap:8px;";
  const addRow = (id: string, name: string, flags: string, description?: string) => {
    const row = element("div");
    row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #ddd;padding:6px 0;";
    const link = element("a", id + ". " + name);
    link.href = testUrl(flags);
    if (description !== undefined) link.title = description;
    link.style.cssText = "padding:8px 0;color:#003a88;";
    const result = resultSelect(id + ". " + name, () => id + ". " + name);
    row.append(link, result.select);
    table.append(row);
  };
  root.append(element("h2", "Test matrix"), table);
  DIAGNOSTIC_MODES.forEach((mode, index) => addRow(String(index + 1), mode.name, "diagnostic=" + index, mode.description));
  for (const [id, name, flags] of extraTests) addRow(id, name, "diagnosticTest=1&" + flags);

  root.append(element("h2", "Custom combination"), element("p", "Choose a renderer and tick the features to disable. The link opens a fresh document with exactly these settings. Unchecked options keep their normal defaults."));
  const form = element("form");
  const rendererLabel = element("label", "Board renderer ");
  const renderer = element("select");
  renderer.name = "renderer";
  for (const [value, label] of [["svg", "Shared SVG"], ["split", "Split SVG"], ["pixi", "Pixi WebGL"]]) {
    const option = element("option", label);
    option.value = value;
    renderer.append(option);
  }
  rendererLabel.append(renderer);
  form.append(rendererLabel);
  const graphicsLabel = element("label", "Graphics filters ");
  graphicsLabel.style.display = "block";
  const graphics = element("select");
  graphics.name = "graphics";
  for (const [value, label] of [["", "Automatic"], ["compatible", "Disabled"], ["enhanced", "Enabled"]]) {
    const option = element("option", label);
    option.value = value;
    graphics.append(option);
  }
  graphicsLabel.append(graphics);
  form.append(graphicsLabel);
  for (const [name, title] of customFlags) {
    const label = element("label");
    label.style.cssText = "display:flex;align-items:center;gap:8px;min-height:44px;";
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.name = name;
    checkbox.value = "1";
    label.append(checkbox, document.createTextNode("Disable " + title));
    form.append(label);
  }
  for (const [name, title] of [["debug", "Enable performance debug"], ["speculation", "Enable legacy speculation (comparison only)"]]) {
    const label = element("label");
    label.style.cssText = "display:flex;align-items:center;gap:8px;min-height:44px;";
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.name = name;
    checkbox.value = "1";
    label.append(checkbox, document.createTextNode(title));
    form.append(label);
  }
  try {
    const saved = new URLSearchParams(sessionStorage.getItem(storageKey + ":custom") ?? "");
    renderer.value = saved.get("renderer") ?? "svg";
    graphics.value = saved.get("graphics") ?? "";
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) input.checked = saved.get(input.name) === "1";
  } catch { /* The form remains usable without storage. */ }
  const customLink = element("a", "Open custom test");
  customLink.style.cssText = "display:block;font-weight:bold;padding:12px 0;color:#003a88;";
  const getCustomFlags = () => {
    const parameters = new URLSearchParams("diagnosticTest=1");
    new FormData(form).forEach((value, key) => {
      if (typeof value === "string" && value !== "") parameters.set(key, value);
    });
    return parameters.toString();
  };
  const customResult = resultSelect("custom combination", () => "Custom " + getCustomFlags());
  const updateCustom = () => {
    const flags = getCustomFlags();
    customLink.href = testUrl(flags);
    try { sessionStorage.setItem(storageKey + ":custom", flags); } catch { /* Optional persistence. */ }
    customResult.refresh();
  };
  form.addEventListener("change", updateCustom);
  form.addEventListener("submit", event => { event.preventDefault(); window.location.assign(customLink.href); });
  updateCustom();
  root.append(form, customLink, customResult.select);
  const debugLink = element("a", "Open game with performance debug");
  debugLink.href = testUrl("debug=1");
  root.append(debugLink);
  const previousPerformanceReport = element("textarea");
  previousPerformanceReport.readOnly = true;
  previousPerformanceReport.rows = 7;
  previousPerformanceReport.style.cssText = "display:block;width:100%;box-sizing:border-box;font:12px monospace;";
  previousPerformanceReport.setAttribute("aria-label", "Last performance report");
  const restorePerformanceReport = () => {
    try { previousPerformanceReport.value = sessionStorage.getItem("cake-performance-report:v1") ?? ""; } catch { /* Optional report. */ }
    previousPerformanceReport.hidden = previousPerformanceReport.value === "";
    previousPerformanceReport.style.display = previousPerformanceReport.hidden ? "none" : "block";
  };
  root.append(previousPerformanceReport);
  restorePerformanceReport();
  window.addEventListener("pageshow", restorePerformanceReport);
  root.append(element("h2", "Report"), element("p", "Copy the results below and send them back. Results are stored in this browser tab only."), report);
  const selectReport = element("button", "Select report");
  selectReport.type = "button";
  selectReport.addEventListener("click", () => { report.focus(); report.select(); });
  root.append(selectReport);
  root.append(element("p", "Service-worker tests skip registration and automatic reloads; they do not bypass an existing controller. Plain HTML and this launcher load no game code, but may still be served by that controller."));
  updateReport();
  window.addEventListener("pageshow", () => {
    // Back/forward cache may restore the launcher with its prior form values.
    updateCustom();
  });
}
