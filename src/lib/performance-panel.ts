import { debugCounters, debugEvents, debugIssue, saveDebugReport, subscribeDebugIssues } from "./performance-debug";

type IdleState = { idle: boolean; board: object };
const idleCounters = ["raf.requested", "raf.executed", "pixi.draws", "pixi.slotGeometryBuilds", "pixi.tabletopBuilds", "pixi.flightGeometryBuilds", "svg.plateBuilds", "svg.cakeBuilds", "worker.started", "worker.slices", "fallback.slices", "presentation.timersFired", "placement.started", "viewport.writes"];
export function mountPerformancePanel(getState: () => IdleState): () => void {
  const panel = document.createElement("details");
  panel.id = "performance-debug";
  panel.style.cssText = "position:fixed;right:6px;bottom:6px;z-index:2147483646;max-width:min(94vw,420px);max-height:70dvh;overflow:auto;background:white;color:#111;border:1px solid #444;padding:6px;font:13px system-ui;box-sizing:border-box;";
  const summary = document.createElement("summary");
  summary.textContent = "Performance debug";
  const notice = document.createElement("div");
  notice.setAttribute("role", "status");
  notice.style.cssText = "white-space:normal;color:#9b2b14;font-weight:600;";
  const report = document.createElement("textarea");
  report.setAttribute("aria-label", "Performance report");
  report.readOnly = true;
  report.rows = 10;
  report.style.cssText = "display:block;width: min(80vw,360px);font:11px monospace;box-sizing:border-box;";
  const snapshot = document.createElement("button");
  snapshot.type = "button";
  snapshot.textContent = "Snapshot";
  const observe = document.createElement("button");
  observe.type = "button";
  observe.textContent = "Start idle observation";
  let baseline: { board: object; counters: Readonly<Record<string, number>>; started: number } | null = null;
  const observation = document.createElement("div");
  observation.setAttribute("role", "status");
  observe.addEventListener("click", () => {
    const state = getState();
    if (!state.idle) {
      baseline = null;
      observe.textContent = "Start idle observation";
      observation.textContent = "Wait for a settled visible board (legacy speculation off).";
      return;
    }
    if (baseline === null) {
      baseline = { board: state.board, counters: debugCounters(), started: performance.now() };
      observe.textContent = "Check idle observation";
      observation.textContent = "Do not touch the game or resize the viewport; check after 60 seconds.";
      return;
    }
    const before = baseline;
    baseline = null;
    observe.textContent = "Start idle observation";
    const after = debugCounters();
    const elapsed = Math.round(performance.now() - before.started);
    if (state.board !== before.board || (after["placement.started"] ?? 0) !== (before.counters["placement.started"] ?? 0) || (after["lifecycle.suspended"] ?? 0) !== (before.counters["lifecycle.suspended"] ?? 0) || (after["viewport.events"] ?? 0) !== (before.counters["viewport.events"] ?? 0) || (after["pixi.resizes"] ?? 0) !== (before.counters["pixi.resizes"] ?? 0)) {
      observation.textContent = "Observation invalidated by input, visibility or viewport activity; repeat without interaction.";
      return;
    }
    const differences = idleCounters.flatMap(name => {
      const delta = (after[name] ?? 0) - (before.counters[name] ?? 0);
      return delta === 0 ? [] : [name + ": +" + delta];
    });
    observation.textContent = elapsed + " ms: " + (differences.length === 0 ? "no counted owned work" : differences.join(", "));
    if (differences.length > 0) debugIssue("IDLE_WORK", observation.textContent);
    refresh();
  });
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Select report";
  function refresh() {
    report.value = saveDebugReport();
    const latest = debugEvents().at(-1);
    notice.textContent = latest ? latest.code + ": " + latest.detail + " (" + latest.count + ")" : "No recorded violations";
  }
  snapshot.addEventListener("click", refresh);
  copy.addEventListener("click", () => { refresh(); report.focus(); report.select(); });
  panel.addEventListener("toggle", () => { if (panel.open) refresh(); });
  const unsubscribe = subscribeDebugIssues(() => {
    refresh();
    summary.textContent = "Performance debug — " + (debugEvents().at(-1)?.code ?? "warning");
    // A compact persistent notification, no animated toast or timeout.
  });
  panel.append(summary, notice, snapshot, copy, observe, observation, report);
  document.body.append(panel);
  refresh();
  const persist = () => { saveDebugReport(); };
  window.addEventListener("pagehide", persist);
  return () => { unsubscribe(); window.removeEventListener("pagehide", persist); panel.remove(); };
}
