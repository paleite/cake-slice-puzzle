# Rendering, animations and React

[Roadmap and status rules](../performance-roadmap.md) · [Measurement](measurement.md)

## Pixi: retained geometry, on-demand rendering

![Before: rebuild every slot every frame; after: retain tabletop and static slots, update only dirty geometry](retained-rendering.svg)

Source: `src/components/PixiBoard.tsx`, `src/presentation/pixi-board-art.ts`, `pixi-cake-details.ts`, `board-view.ts`. Pixi autoStart and sharedTicker are false; application RAF is finite. Full scene reconstruction on active frames is confirmed, not an idle infinite loop. Water Sort provides a retained-resource comparison, not proof that Pixi solves the Redmi issue.

- [ ] **PIX-01 · P1 · EXPERIMENTAL — Static tabletop and fixed plate geometry.** Depends OBS-02 counters.
  - [ ] Construct tabletop and fixed projection per slot once; split ceramic geometry from animated cake and flight geometry; rebuild only when geometry/style inputs genuinely change or context is restored.
  - [ ] Track geometry creation and rebuild counts; verify all 20 slots, projection, depth order, bounds, shadows/toppings/smiley and resize parity. No static rebuild per frame.
  - Trade-off: additional retained objects/memory and ownership boundaries; avoid caching unbounded variants.
  - Evidence: full tabletop/slot clear in drawPixiBoard source.

- [ ] **PIX-02 · P1 · EXPERIMENTAL — Dirty-slot retained rendering.** Depends PIX-01.
  - [ ] Define stable render keys including slice counts/order, hidden slices, rotation/sector pose and visual policy; track changed slots explicitly, reuse Graphics/GraphicsContext or suitable cached resources, keep flight layer separate.
  - [ ] Preserve actual perspective, layering and clear effects; when clearing, animate scale/rotation/opacity of existing art if equivalent rather than retessellating; regenerate only geometry requiring changed projection.
  - [ ] Tests: static slots untouched during one/two/three plate rotations, flight and clear; no leftover graphics after emptying, restart, context restore. Screenshot/pixel tolerance and visual checks across resolutions.
  - Trade-off: invalidation correctness and retained GPU memory; do not assume transform-only rotation is equivalent to perspective projection.

- [ ] **PIX-03 · P1 · EXPERIMENTAL — Draw only when presentation changes Pixi content.** Depends PIX-02 or independent phase gating.
  - [ ] Activation wave and HUD effects use HTML/CSS; render initial placed board once, no Pixi RAF for activation-only phase. Skip unchanged pose/settle beats; draw at final pose once; no idle RAF or render calls.
  - [ ] Use actual dirty signals, not every React commit; coordinate resize and animation invalidations to avoid duplicate draws in a frame.
  - [ ] Browser tests count RAF/draws during activation, rotation, resolve, settle and idle; assert visual fade continuity (#27) and no missing final frame.
  - Trade-off: need exact invalidation for transitions/resize; no intended visual cost.

- [ ] **PIX-04 · P1 · EXPERIMENTAL — Explicit renderer ownership.** Depends LIFE-01.
  - [ ] One owner for init, resize observer, context events, frame jobs, resources; handle async init after unmount, partial init failure, context lost/restore, repeated navigation; stop draws before destroy and clear references.
  - [ ] Controlled context recovery or explicit fallback/retry (no repeated recreation loop); test context loss, same owner throughout state updates and no draws after disposal. Inspect Pixi-owned internal timers/tickers/listeners; do not equate app autoStart=false with proof of library quiescence.
  - Trade-off: lifecycle code and tests; better failure diagnostics.

- [ ] **PIX-05 · P2 · BACKLOG — Direct numeric vertex geometry.**
  - [ ] Profile projected path string creation, toFixed, regex split/Number, tessellation and Graphics churn; share geometric source while emitting numeric vertices directly for Pixi, cache static paths.
  - [ ] Compare projection coordinates/visual results to existing SVG geometry; no duplication of physical rules; verify bounded path cache.
  - Trade-off: abstraction/precision changes, maintenance and memory; implement only measured hotspots.

- [ ] **PIX-06 · P2 · BACKLOG — Resolution/antialias options.**
  - [ ] Compare DPR 1/1.5/2, existing pixelRatio=1, antialias on/off, device refresh rate and framebuffer limits. Record GPU/render time where available, visual screenshots, heat/energy observations.
  - [ ] Prefer explicit low-power quality setting or measured stable heuristic with hysteresis; no per-frame quality oscillation. Resize only on actual physical dimensions.
  - Trade-off: sharpness and edges vs fill-rate/framebuffer memory; do not silently degrade graphics before no-quality-cost fixes.

- [ ] **PIX-07 · P3 · DEFERRED — Texture/sprite/mesh or renderer alternatives.**
  - [ ] Compare retained vectors, cached raster art, sprites/meshes, static texture atlases, or another renderer only if profiling warrants. Keep default SVG until parity and device evidence justify switching.
  - [ ] Measure texture uploads, GPU memory, initialization, context count, visual quality at DPR changes and offline bundle cost.
  - Trade-off: additional assets and GPU lifecycle complexity; changing renderer alone previously failed to fix Redmi blackouts.

## SVG and decorative artwork

![Before: animated component reconstructs static and dynamic art; after: fixed geometry and decorations cached, only moving slices updated](svg-caching.svg)

Source: `src/components/Plate.tsx`, `PlateArt.tsx`, `CakeBody.tsx`, `SliceFlight.tsx`, `src/presentation/cake-geometry.ts`, `src/styles.css`.

- [ ] **SVG-01 · P1 · EXPERIMENTAL — Stable projections, plate art and static geometry.**
  - [ ] Precompute fixed slot projections, hit polygons, plate paths and tabletop; memoize static art with stable inputs, share immutable geometry not DOM nodes with duplicate SVG IDs.
  - [ ] Avoid recalculating plate ceramic geometry on every CakeBody rotation/sector progress; cache bounded per-slot/composition/style data, handle resize/renderer flags correctly.
  - [ ] Measure geometry-build and React-commit counts; preserve all visual geometry, unique gradient/filter IDs and accessible hit targets.
  - Trade-off: small retained memory; invalidation keys must include actual inputs.

- [ ] **SVG-02 · P1 · PLANNED — Isolate animated SVG subtrees.** Depends SVG-01.
  - [ ] Memoize only stable props/subtrees (plate, cake material/defs/toppings where valid); rebuild paths only for changed geometry. No flat transform approximation of perspective without parity evidence.
  - [ ] Compare independent plate/flight updates to current whole scene rerenders; check DOM mutation counts and frame times during dense-board animation.
  - Trade-off: memoization has comparison/retention overhead; verify rather than blanket useMemo/memo.

- [ ] **SVG-03 · P2 · BACKLOG — Shadow/filter simplification.**
  - [ ] Use existing compatible flag to isolate Gaussian blur, CSS drop shadows and SVG contact shadows. Compare cached/pre-rendered shadow, simple translucent geometry, reduced blur extent and original.
  - [ ] Retain aesthetic unless device evidence supports quality mode; test compositing, clipping and visual parity separately.
  - Trade-off: softness/depth or asset memory vs possible GPU/raster cost.

- [ ] **SVG-04 · P2 · BACKLOG — Pattern/gradient and texture experiments.**
  - [ ] Isolate noPatterns/noGradients separately, measure dynamic path and browser paint costs; consider reusable raster crumb textures, gradients shared within valid SVG scopes, static preview sprites.
  - [ ] Test quality at multiple zoom/DPR, texture load/cache and offline behavior. Preserve existing fallback modes.
  - Trade-off: potential detail loss, asset size/memory and cross-browser differences.

- [ ] **SVG-05 · P1 · PLANNED — Fullscreen background and overlay isolation.**
  - [ ] Use noCountertop/noOverlay/noBackground/noShadows individually, then combinations with same saved board. Compare fixed transparent repeated SVG vs one static composited asset or CSS-only background, including resizing and toolbar motion.
  - [ ] Preserve normal aesthetic as closely as possible; compare screenshots, painting/compositing counters and real Redmi/Safari behavior. Keep failures in ledger.
  - Trade-off: bitmap asset size, scaling and reduced independent control; static SVG is not proven to consume continuous CPU.

- [ ] **SVG-06 · P2 · BACKLOG — Tray artwork and split/shared SVG experiment.**
  - [ ] Compare retained live tray SVG vs cached raster/texture previews; compare split SVG root vs shared root under matched visual flags; measure DOM, paint and memory rather than asset count.
  - [ ] Preserve responsive crispness, tray hit targets and selected-state styling; keep standalone tests for board/HUD/tray.
  - Trade-off: image resolution vs raster cost; split roots can increase surfaces/compositing. No renderer migration without evidence.

## React and animation ownership

![Before: many independent frame callbacks and repeated subtree work; after: active-only clock and isolated state subscriptions](animation-clock.svg)

- [ ] **UI-01 · P1 · EXPERIMENTAL — Avoid inactive renderer construction.**
  - [ ] Branch before creating SVG tabletop/plate/flight React elements in Pixi/noBoard mode; extract renderer-specific view while preserving shared hitboxes, rewards and accessibility.
  - [ ] Assert inactive renderer elements/geometry not constructed (not just absent in DOM); compare rendering counters.
  - Trade-off: small component extraction; no intended visual/behavior change.

- [ ] **UI-02 · P1 · EXPERIMENTAL — React render isolation.**
  - [ ] Measure commits first; selectors return stable references, avoid repeated selection of same plate, stable callbacks/projections and targeted memoization of board/tray/HUD. Keep presentation changes from recomputing unrelated art.
  - [ ] Profile board-view historical rotation scans, repeated HUD reductions and activation mark lane scans; cache/precompute only when measured. Avoid redundant state setters in effects and preserve exact pose.
  - [ ] Test idle zero commits after settle, no unrelated tray updates during board frames, settings/menu/restart and strict-mode cleanup.
  - Trade-off: more explicit component boundaries; memoization itself not free. No infinite render loop confirmed by source audit.

- [ ] **UI-03 · P1 · PLANNED — Finite, coordinated animation scheduling.**
  - [ ] Audit rotation, sector motion, flight, presentation timer and Pixi RAF ownership; consolidate into active-only clock only if multiple callbacks materially cost work. Subscribe only active objects, avoid global React rerender every frame.
  - [ ] Explicit start/end/cancel/pause; zero scheduled callbacks once settled, no stale timer advances, shared timestamp where necessary; test high-refresh and reduced motion.
  - Trade-off: coordination complexity, visual timing risk; existing hooks already finite, don't replace working clocks merely for abstraction.

- [ ] **UI-04 · P1 · EXPERIMENTAL — Preserve effects without hidden computation.**
  - [ ] Keep staggered 280 ms ring fade, plate drop/receive, score pop, clears and combos; avoid redraw under CSS-only effects, avoid remount-driven replay, remove expired invisible overlays if measured beneficial. No continuous spinner while waiting on worker.
  - [ ] Test activation continuity, combo completion, accessible status, reduced motion and settled counters; measure before changing duration.
  - Trade-off: shorten/disable effects only as explicit low-power option if no-cost optimizations insufficient.

- [ ] **UI-05 · P2 · BACKLOG — Adaptive animation quality.**
  - [ ] Consider caps on animation frame rate, reduced texture/detail during moving phases or explicit low-power mode; compare smoothness and energy on 60/120 Hz devices. Preserve final pose and transfer timing.
  - [ ] Keep user reduced-motion preference independent; avoid continuous FPS polling/quality oscillation. Document accepted visual change.
  - Trade-off: motion smoothness vs energy; do not adopt solely because frame count decreases.

## Decision record

All optimizations above are prospective. Record actual measured benefits, visual regressions, failed variants and reverts by stable ID. Pixi rendering is experimental and not a proven fix for the reported device blackout.

## 2026-12-01 grouped implementation

See [batch evidence](evidence/2026-12-01-demand-driven.md). PIX-01, PIX-02, PIX-03, PIX-04, SVG-01, UI-01, UI-02, UI-04 have implementation coverage in this batch (some partial). They remain unchecked pending verification and remaining acceptance criteria; no device-energy claims. Existing prospective descriptions are the original baseline/design, not current runtime claims after this change.
