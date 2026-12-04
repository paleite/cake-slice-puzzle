> **Current recording UX:** the live debug panel and sessionStorage reports below are historical. See [session recording and audit](session-recording.md) for the opt-in settings switch, bounded in-memory aggregates and clipboard export. No new browser automation or dashboard.

# Measurement, debug mode and device feedback

[Roadmap and status rules](../performance-roadmap.md)

## Architecture

![Before: developer tools required; after: bounded debug events feed a local panel and export](debug-feedback.svg)

- [ ] **OBS-01 · P0 · PLANNED — Reproducible baseline.** Depends on no other item. Current CI times actual resolver searches, not total browser work or battery. Record reference builds before changing defaults.
  - [ ] Capture fresh-open, restored sparse/dense board, settled idle (60 s and 5 min), active single/multiple clear, final tray placement, rapid selection, restart/undo, game over, tab hidden/resume and screen-lock tests.
  - [ ] Use deterministic saved-state fixtures (ordinary, crowded, worst-case connected components, refill, catalyst); preserve user saves. Record fixture hash, seed, policy version, build SHA and test script.
  - [ ] Test shared SVG, split SVG and Pixi; same viewport, DPR, motion setting and graphics flags. Use existing diagnostic matrix, normal vs private Safari, standalone PWA where relevant, affected Redmi browser and desktop Chromium/WebKit. Browser emulation is not a real device.
  - [ ] Record baseline distributions (median/p95/p99/max, sample counts, warm/cold cache separately), CPU/render counters, latency, heap where supported, and external energy data if available. Compare paired runs rather than comparing unrelated boards.
  - [ ] Store raw or summarized results with PR link under `evidence/`; label machine, OS/browser versions, refresh rate, thermal/power conditions, visibility and flags.
  - Trade-off: profiling costs time; instrumentation itself changes timing. Separate debug-on diagnostic runs from debug-off representative performance runs.
  - Evidence: existing Node CI benchmark linked in roadmap; no mobile battery profile yet.

- [ ] **OBS-02 · P0 · EXPERIMENTAL — Low-overhead owned-work counters and spans.** Measure causes rather than sampling everything at 60 Hz.
  - [ ] Define typed event/counter schema and stable codes by subsystem, monotonic timestamp, request/presentation/renderer generation ID, build SHA, renderer and configuration. Define count/units/reset semantics.
  - [ ] Worker: urgent/speculative jobs started/completed/cancelled/paused, slices/iterations/visited/expanded states, elapsed execution time inside slices, wall latency, refill attempts/work, cache hits/misses/evictions/checkpoint retention, outstanding timers and pending jobs. Batch counters at phase boundaries or on explicit snapshot request; never post one message per state.
  - [ ] Main: placement-to-feedback, placement-to-plan-ready, plan-ready-to-rotation, placement-to-settled, worker startup/failure/fallback; React commits via opt-in Profiler-compatible diagnostic build or explicit component instrumentation (production React Profiler availability must be verified).
  - [ ] Render: owned RAF requested/cancelled/executed, active animation jobs, Pixi draws and per-slot/tabletop/flight geometry rebuilds, SVG geometry builds, canvas resize calls vs dimension changes, viewport events vs writes, context loss/restoration.
  - [ ] Infrastructure: presentation timer ownership, worker construction/termination, service-worker controller changes/reloads/update attempts, visibility transitions, storage writes and serialized bytes, history size.
  - [ ] Feature-detect PerformanceObserver long tasks/long animation frames, memory APIs, navigation timings and resource timings; show unsupported/not collected rather than zero. No reliance on nonstandard Safari battery/heap APIs. Distinguish elapsed execution proxy from actual CPU time; RAF rate is not GPU time or energy.
  - [ ] Verify instrumentation counters against test spies and synthetic known workloads. Do not retain game snapshots or full stacks in hot paths.
  - Trade-off: counters add overhead. Keep hot-path aggregation opt-in and bounded; no periodic timer required to collect a snapshot.
  - Evidence: planned, no browser measurements yet.

- [ ] **OBS-03 · P0 · EXPERIMENTAL — Debug-only on-device panel and invariant toasts.** Depends OBS-02 schema. Safari on iPhone makes console inspection cumbersome. Build on existing URL diagnostics and standalone launcher rather than a new dependency.
  - [ ] Add independent boolean `debug=1` (default false) to typed diagnostics parser and custom launcher controls; preserve across generated links when selected. Keep `noSpeculation`, renderer and visual flags independent. Add tests for default off, explicit false/invalid values and combinations. Do not silently persist debug into normal game settings.
  - [ ] Lazy-load debug UI only when enabled; no debug panel/toasts, polling, worker instrumentation messages or report storage writes when off. Check flag before constructing costly payloads. Runtime safety checks necessary for correctness remain active regardless of debug.
  - [ ] Provide small DOM/CSS panel, available on phone without console: build/configuration, visibility, job counts, render counts, recent violations, on-demand snapshot, reset counters, collapse, dismiss, copy/export plain-text or JSON report (selectable text fallback if clipboard denied). Avoid SVG, filters and animations for panel itself; accessible labels, readable mobile layout, no game input interception outside panel.
  - [ ] Invariant warnings appear as static toast/status only when debug enabled. Include code, severity, brief human-readable expected vs actual, time, owner/request ID and report reference. Deduplicate repeated violations by code+owner, increment occurrence count and rate-limit toasts; keep last N events (initial candidate 100, configurable after measurement). No toast-per-frame, no modal alerts or uncaught throws solely for diagnostic failures. Do not suppress real exceptions or change move outcomes.
  - [ ] No heartbeat/RAF to update an idle panel. Render on relevant events, user snapshot, or bounded batch while active; avoid self-observation feedback loops. Record debug UI overhead and compare to debug-off runs.
  - [ ] Preserve recent diagnostic summary locally in debug mode only (bounded sessionStorage, throttled/event-boundary writes, graceful storage denial), separate from game saves. Recover last report from standalone launcher after navigation/reload where possible; use browser Back if rendered game disappears. A GPU-wide blackout may hide even the panel, and abrupt termination may lose last events; do not promise guaranteed delivery. No automatic uploads or identifiers beyond build/config, optional explicit board snapshot for reproduction.
  - [ ] Add readable startup/worker error and WebGL loss event capture, safe report on reload, export via copy or share/download if supported; never clear player data. Distinguish debug event from a diagnosis of underlying browser driver.
  - [ ] Unit/contract checks and manual browser verification: debug off has no panel/events/storage or timers; debug on emits test-injected violation, deduplicates, caps buffer, exports with correct config, survives Back/reload, works without clipboard/storage and respects reduced motion.
  - Trade-off: debug UI can affect compositing and workload; test debug-off separately. It cannot replace Safari remote profiling or physical energy measurement.
  - Evidence: proposed, not implemented.

- [ ] **OBS-04 · P0 · EXPERIMENTAL — Executable resource invariants.** Depends OBS-02/03 for user-facing events; enforcement belongs to owning boundary.
  - [ ] `IDLE_WORK`: after presentation, worker idle and finite UI effects settle, no owned scheduled work/RAF/draws/rebuilds until real input/resize. Check counters at transitions and explicit snapshots; test with an external observation window, not a production watchdog.
  - [ ] `HIDDEN_WORK`: after pause acknowledgment, no worker iterations, owned animation callbacks or new jobs until visible; allow a documented bounded in-flight quantum or terminate if necessary.
  - [ ] `STALE_RESULT` / `DOUBLE_COMMIT`: only current request + board generation may commit once; stale responses may be expected after cancellation, count them but flag only if applied or unexpected.
  - [ ] `WORKER_BUDGET`: hypothetical work cannot exceed policy, nor reset via selection; actual search never cut off by speculative policy.
  - [ ] `RAF_AFTER_DISPOSE`, `DUPLICATE_OWNER`, `TIMER_AFTER_DISPOSE`: no callbacks acting on disposed renderer, at most one lifecycle owner/timer chain; distinguish intentional cancelled callbacks from actual execution.
  - [ ] `REDUNDANT_RESIZE`, `STATIC_GEOMETRY_REBUILT`, `UNNEEDED_DRAW`: compare actual dimensions/content keys and phase; no false alarms on real invalidations, initial load, context restore or explicit diagnostics.
  - [ ] `PRESENTATION_ORDER`: no rotation/transfer before certified result and activation gate, no duplicate activation, no stale timer advances, reduced motion skips gate when appropriate.
  - [ ] `CACHE_LIMIT`, `REPORT_LIMIT`: bounded retained entries/checkpoints/report. Report measured or proxy bounds honestly, do not claim exact heap bytes from state count.
  - [ ] Inject each violation in automated tests; verify correct owner prevents or safely handles it, debug toast/report only when enabled. Tests must fail actual invariant regressions even when debug UI is off.
  - Trade-off: assertions can be expensive; enforce by construction first, debug-only observations second, external regression checks third.
  - Evidence: no current comprehensive idle-work contract.

- [ ] **OBS-05 · P0 · EXPERIMENTAL — CI performance regression harness.**
  - [ ] Exercise deterministic workload fixtures with Vitest and injectable worker/clock/renderer doubles; use the local debug panel for manual real-browser idle observations. The Playwright suite was removed by maintainer decision; do not reintroduce a browser automation pipeline without agreement.
  - [ ] Cover pending cancellation/restart/undo, hidden/resume, renderer context loss, same-size resize, mount/unmount, long-tail searches, no-motion and each renderer. Use injectable visibility/clock/worker doubles where browser automation cannot hide a page reliably; add real-device validation.
  - [ ] Test exact planner against independent oracle and current fixtures; compare old/new rank/path and replay, not just score. Run strict lint, unit tests and build in one CI workflow; browser/offline acceptance is manual.
  - [ ] Prefer deterministic work-count gates over brittle absolute milliseconds; calibrated latency thresholds/relative comparisons in dedicated benchmark job. Record CI variance and benchmark distributions; do not turn noisy timing alone into merge blockers.
  - Trade-off: additional CI time; separate quick contract suite from optional heavier benchmark suite.

- [ ] **OBS-06 · P1 · EXPERIMENTAL — Controlled browser comparisons.**
  - [ ] Extend standalone matrix with `debug=1` and performance-oriented scenarios (baseline, no speculation, no motion, compatible graphics, Pixi DPR1, no board/HUD/tray/background). Keep exact same fixture, renderer and other flags when isolating a variable.
  - [ ] Report idle 60 s deltas and per-move deltas, time to feedback/plan/settle, job counts, draw/geometry counts and violations. Distinguish manually observed flicker/black/heat from numeric metrics.
  - [ ] Add report comparison instructions and optional local import/diff of exported reports only if justified; no external telemetry.
  - Trade-off: flags may alter layout/appearance; combine only after single-factor tests.

- [ ] **OBS-07 · P1 · BACKLOG — Actual device energy and profiling.**
  - [ ] Compare repeated matched sessions on iPhone Safari, standalone and Redmi with consistent brightness, refresh rate, battery level/charging state, power mode, background apps and thermal conditions; record duration, workload, idle/active separately.
  - [ ] Use platform tools where available (Safari Web Inspector/Timelines via paired Mac, Instruments or OS energy reporting, Chromium tracing/DevTools worker profiles). Verify tools/support before claiming specific counters. Browser Battery Status API is not an energy meter and may be absent.
  - [ ] Report limitations, variance, temperature/battery observations as proxies; no invented mAh or power figures. Repeat debug-off for representative energy measurement.
  - Trade-off: real device testing requires manual effort and access; no exact energy attribution from JavaScript counters alone.

- [ ] **OBS-08 · P2 · BACKLOG — Longitudinal benchmark and report retention.**
  - [ ] Add dated benchmark history, stable scenario IDs and configuration hashes. Compare changes one at a time; link raw artifacts or small redacted summaries in PRs.
  - [ ] Optional local trend visualization from exported reports, no analytics backend by default; expire old diagnostic artifacts, maintain privacy.
  - Trade-off: tooling maintenance; implement only if repeated comparisons justify it.

## Report example (proposed, illustrative)

```text
build: <commit> | renderer: svg | debug: on | visibility: visible
scenario: dense-idle | observation: 60s | fixture: <hash>
worker urgent/speculative jobs: 0/0 | iterations delta: 0
owned RAF: 0 | draws: 0 | geometry builds: 0 | viewport writes: 0
violations: 0 | long-animation-frame: unsupported
last move: feedback 12ms / plan 180ms / settled 1020ms (example, not measurement)
```

Record before/after using the same build configuration and observation protocol. Counters establish absence of owned work under a tested workload, not zero CPU/GPU usage for the browser.

## 2026-12-01 grouped implementation

See [batch evidence](evidence/2026-12-01-demand-driven.md). OBS-02, OBS-03, OBS-04, OBS-05, OBS-06 have implementation coverage in this batch (some partial). They remain unchecked pending verification and remaining acceptance criteria; no device-energy claims. Existing prospective descriptions are the original baseline/design, not current runtime claims after this change.
