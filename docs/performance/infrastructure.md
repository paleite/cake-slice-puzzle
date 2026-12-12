# Application lifecycle, browser and memory

[Roadmap and status rules](../performance-roadmap.md) · [Measurement](measurement.md)

![Before: background work has no explicit visibility gate; after: suspend owned resources and resume the pending action](lifecycle.svg)

- [ ] **LIFE-01 · P0 · EXPERIMENTAL — Visibility-aware lifecycle contract.** Source: game-store, resolver client/worker, presentation driver, motion hooks, PixiBoard, bootstrap. Current browser throttling is not application-level cancellation.
  - [ ] Model visible idle, resolving, presenting, hidden/suspended and disposed states; visibility is an orthogonal lifecycle dimension, not a replacement for logical game status. One owner per job/timer/renderer, explicit transitions and cancellation semantics.
  - [ ] Handle initial hidden state, visibilitychange, pagehide/pageshow (including BFCache), screen lock insofar as signaled by browser, and unmount/HMR. Do not rely on unload delivery. Gate starts while hidden.
  - [ ] Stop speculative work immediately; pause urgent worker after bounded current quantum with acknowledgment or terminate/restart same immutable pending request. No work after acknowledged suspension. Preserve committed game, request identity and exactly-once resume.
  - [ ] Stop application-owned RAF/timers, prevent new animation jobs and stale callbacks. On resume restore consistent final pose or skip expired presentation phases; never advance logical state twice. Test actual/pending/committed distinctions and reduced motion.
  - [ ] Test hidden at startup, hide during worker/refill/activation/rotation/clear, rapid hide/show, restart, page restore and disposal. Counters prove idle/hidden invariants; real iPhone lock/switch test.
  - Trade-off: possible lost unfinished computation when terminating, memory when pausing, skipped presentation on resume. No lost committed move.
  - Evidence: no current explicit visibility policy.

- [ ] **LIFE-02 · P1 · EXPERIMENTAL — Resource teardown and ownership audit.**
  - [ ] Inventory worker, timer, observer, listener, canvas, Graphics/cache, subscriptions, pending promises; document owner, acquire/start, cancel/stop, release and failure path.
  - [ ] Ensure idempotent disposal, HMR cleanup, no callbacks after disposal, no duplicate observers/listeners on rerender; test repeated mount/unmount and partial initialization. Keep page-lifetime listeners only where intentional.
  - Trade-off: small lifecycle complexity; avoid global resource manager if local ownership sufficient.

- [ ] **LIFE-03 · P2 · BACKLOG — Multiple tabs and PWA sessions.**
  - [ ] Measure duplicated work when multiple visible/hidden game tabs exist; define independent game/request ownership, visibility-first cancellation and storage conflict policy. Consider cross-tab coordination only if real need.
  - [ ] Test no cross-tab stale commits or unintended save overwrite; no always-running leader-election polling.
  - Trade-off: coordination and persistence complexity; never silently terminate another player's valid session.

- [ ] **LIFE-04 · P2 · BACKLOG — Failure/recovery UX and backpressure.**
  - [ ] Make pending/error/paused states visible without continuous animation; coalesce redundant resize/selection events, reject duplicate placement while pending, bounded retry/backoff only for real failure, explicit retry.
  - [ ] Verify no hot loops after failure, report debug event with owner and reason. Distinguish application error from browser GPU blackout.
  - Trade-off: rare visible waiting, fewer automatic retries.

## Browser and infrastructure

![Before: repeated viewport events and cache transitions; after: deduplicated dimensions and controlled cache activation](browser-infrastructure.svg)

- [ ] **WEB-01 · P1 · EXPERIMENTAL — CSS-first viewport and deduplicated fallback.** Source: bootstrap writes rounded app height on visualViewport resize/scroll, window resize/orientationchange.
  - [ ] Compare existing noViewportSync flag and CSS 100dvh under portrait/landscape, address bar, keyboard, standalone and safe areas. Prefer CSS where parity exists; fallback writes only on changed rounded height.
  - [ ] Coalesce bursts at most once per needed frame; cancel scheduled update and remove owned listeners on disposal/hidden where appropriate. No continuous viewport polling.
  - [ ] Assert event count vs actual writes; test identical dimensions produce zero writes and layout still matches expected board/tray sizing.
  - Trade-off: CSS browser compatibility, viewport semantics; do not remove fallback without device evidence.

- [ ] **WEB-02 · P1 · EXPERIMENTAL — Deduplicated Pixi framebuffer resize.** Source: PixiBoard ResizeObserver invokes resize and draw unconditionally.
  - [ ] Track logical width/height and resolution/physical framebuffer dimensions; resize only when renderer contract requires change, update stage transform if logical dimensions changed, coalesce draw with render invalidation.
  - [ ] Test identical observer entries, DPR/orientation change, hidden zero-size host, initial layout and context restoration; no resize feedback loop or unnecessary buffer allocation.
  - Trade-off: bookkeeping; no intended visual cost.

- [ ] **WEB-03 · P1 · EXPERIMENTAL — Version-consistent service worker lifecycle.** Source: vite.config Workbox skipWaiting/clientsClaim/NetworkFirst, bootstrap immediate registration update and controllerchange reload. Not proven battery cause; repeated deployments and stale cache can confound diagnostics.
  - [ ] Compare Water Sort versioned shell/asset strategy; audit precache manifest, navigation strategy, scope, cache names, update frequency, failed install and offline worker script loading. Avoid forced reload during pending or committed presentation; defer activation safely to explicit update/next session, retain version-consistent resources.
  - [ ] Preserve offline functionality and saved games; scope cache cleanup to this app, never clear unrelated origin caches/localStorage. Test upgrades from old versions, offline launch, interrupted update, multi-tab, worker script and no reload loop.
  - [ ] Measure registration/update/reload counts and network activity; distinguish service worker from computation worker. Document noServiceWorker does not bypass existing controller; use dedicated out-of-scope test origin/path or explicitly scoped unregister/cache test if necessary and safe.
  - Trade-off: update delay vs consistency, offline reliability, less unexpected work. No assumption of Next.js/Turbopack bug in Vite.

- [ ] **WEB-04 · P2 · BACKLOG — Asset loading and bundle efficiency.**
  - [ ] Profile startup module parse/compile, lazy Pixi and debug/diagnostic modules, SVG/font transfer, precache size and duplicate asset variants. Lazy-load optional code without breaking offline availability.
  - [ ] Evaluate pre-rendered artwork bundle cost and cache reuse; version assets, test slow/offline startup and worker chunks.
  - Trade-off: smaller initial work vs lazy startup latency/offline complexity.

- [ ] **WEB-05 · P2 · SUPERSEDED — Browser rendering compatibility experiments.**
  - [ ] Keep existing standalone diagnostic matrix and negative results; test plain HTML, quiet shell and individual add-back, filters, background, tray, viewport, SW and renderer separately. Capture model/OS/browser/GPU info only if available, do not infer driver defect from black pixels.
  - [ ] Compare normal/private sessions, debug-off and clean versioned cache. Distinguish CPU/GC, paint/compositor/GPU issues and startup errors; controlled device evidence before selecting graphics degradation.
  - Trade-off: testing effort; blackouts and battery drain may be distinct.

- [ ] **WEB-06 · P3 · DEFERRED — Optional low-power preference.**
  - [ ] After no-quality-cost optimizations, combine independently measured settings into opt-in low-power mode (motion/filters/DPR/frame rate). Persist user preference only explicitly, keep debug separate. Test accessible settings and reversible default.
  - Trade-off: lower visual quality/smoothness; no automatic battery detection requirement or assumptions about browser battery API.

## Memory and persistence

- [ ] **MEM-01 · P1 · PLANNED — Bound retained search/render memory.**
  - [ ] Measure active frontier, suspended checkpoints, completed plans, refill cache, Pixi resources, SVG memo caches and debug history high-water marks; avoid retaining obsolete board snapshots. Link RES-06/08, PIX-04 and OBS-03 rather than duplicate implementation.
  - [ ] Test sustained gameplay/restarts/context recreation, verify stable bounds and release of owned resources. Use heap measurement only where supported; count proxies separately.
  - Trade-off: cache eviction/recomputation; exact active search cannot be silently truncated.

- [ ] **MEM-02 · P2 · BACKLOG — Undo history structural sharing.** Current maximum 200 history entries.
  - [ ] Measure retained objects/serialized bytes, verify immutable structural sharing and no unnecessary cloning; consider compact deltas/checkpoints only if justified. Keep 200 undo depth unless explicitly accepted change.
  - [ ] Test long undo chains, persistence and exact seeded outcomes.
  - Trade-off: compression complexity vs memory; reducing depth costs UX.

- [ ] **MEM-03 · P2 · EXPERIMENTAL — Persistence write boundaries.**
  - [ ] Count localStorage operations and bytes, avoid writes for identical state, preserve actual committed move and highscore boundaries. Consider asynchronous storage only if measured blocking; do not debounce away durable progress.
  - [ ] Test storage denied/quota, hide/reload after commit, restart/undo, offline, version compatibility and crash/recovery semantics.
  - Trade-off: consistency and durability vs main-thread cost; current writes are finite, not proven continuous drain.

## Decision record

All items above are planned/backlog/deferred. Append measured results and failed/reverted experiments rather than removing them. No production lifecycle or persistence change in the roadmap PR.

## 2026-12-01 grouped implementation

See [batch evidence](evidence/2026-12-01-demand-driven.md). LIFE-01, LIFE-02, WEB-01, WEB-02, MEM-03 have implementation coverage in this batch (some partial). They remain unchecked pending verification and remaining acceptance criteria; no device-energy claims. Existing prospective descriptions are the original baseline/design, not current runtime claims after this change.

### Android direction

WEB-03: maintainer's desktop CPU profiles were healthy; close service-worker CPU investigation as a primary suspect. Cache/version consistency is independent of CPU. Reopened after maintainer confirmed the reload symptom disappears with noServiceWorker; see [service worker session lifecycle](../service-worker-session-lifecycle.md). WEB-05 is superseded by AND-01–03 in [the Android plan](../android-rendering-and-queue.md). Preserve earlier negative results; validate the coherent playable profile on the reported device, not another feature matrix.

### WEB-03 session-lifecycle fix

The maintainer's successful noServiceWorker comparison motivates the documented [Workbox waiting / cached-shell implementation](../service-worker-session-lifecycle.md). Keep this item experimental until desktop two-release and offline acceptance passes. No evidence that this resolves the separate Redmi blackout or proves a battery reduction.

### Factory reset
[Decision record and verification contract](../factory-reset.md): MEM-03 / LIFE-02 explicit deletion of all game-owned localStorage keys and cancellation of pending work, followed by default URL navigation. WEB-03 offline application cache retained. LIFE-03 cross-tab conflict policy remains open; confirmation instructs users to close other game tabs. No roadmap item marked complete; no device-energy claims.
