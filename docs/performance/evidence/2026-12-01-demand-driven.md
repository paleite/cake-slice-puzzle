# Demand-driven and idle-work batch — 2026-12-01

Baseline: main 8cd5c43 (roadmap merged, production code unchanged from 29fdab4). This batch groups independent no-intended-rule-change optimizations. See [roadmap](../../performance-roadmap.md). Performance improvements are source-level reductions in work; no real-device energy measurement yet.

![Demand-driven execution](../resolution-timeline.svg)

## Implemented scope (experimental)

- [x] RES-01 / TRAY-01: default actual-only worker, lazy creation; no hypothetical refill generation by default. Legacy comparison `speculation=1`; `noSpeculation=1` overrides. Old comparison remains unbounded, not recommended for normal use.
- [x] RES-02 / LIFE-01: generation-guarded worker ownership; terminate on hide/pagehide/cancel/dispose; pending move resumes unchanged on visible/pageshow, committed presentation can be skipped. Node fallback remains synchronous; browser fallback yields in cooperative quanta (RES-09).
- [x] RES-03 / UI-04: immediate cheap matching-component preview, original stagger/fade, exact result plus remaining activation window gates rotation. Potential activation is not a certified transfer; slow search may visibly outlast preview. Reduced motion skips feedback timing.
- [x] PIX-01/02/03: tabletop built once, fixed projections, per-slot geometry/pose keys, clear pose transform-only when geometry stable, flight layer updated only when changed; no RAF for activation-only phases, render only dirty content. Ceramic still rebuilt when its slot geometry changes; full ceramic/cake separation remains open. Initial/context resize may draw independently.
- [x] SVG-01 / UI-01/02: stable slot projections/hit targets, memoized ceramic and tray previews, memoized board/tray, inactive SVG element construction skipped. Deeper dynamic geometry caching and per-component commit profiling remain open.
- [x] WEB-01/02: deduplicate height writes and same-size Pixi resize; skip hidden callbacks. CSS-first migration, DPR-change handling and coalescing distinct sizes remain open.
- [x] MEM-03: skip identical serialized game writes (one extra storage read); keep commit durability.
- [x] OBS-02/03/04/06: opt-in debug counters, aggregate worker execution/slices when queue drains, bounded issues, on-demand local report, manual idle observation, persistent warning summary and report recovery in launcher. No periodic debug polling; no automatic upload. Partial instrumentation only: no per-search visited/expanded counts or real CPU/energy, no full invariant-code suite, no heap/long-frame instrumentation. Worker metrics from a terminated worker may be lost.
- [x] OBS-05: extend unit/browser regressions for defaults, actual-only behavior, debug opt-in/off, preview, lifecycle and idle counts. Existing correctness/score/geometry/persistence checks remain. Tests authored, results must be recorded from CI before acceptance.

## Before/after expectations (not measured)

| Work | Baseline | Candidate |
| --- | --- | --- |
| Startup / selection | Schedule eligible hypothetical placements | Zero default schedule commands |
| Hidden pending worker | Browser-managed throttling | Terminated; recreate pending request on resume |
| Worker failure | Synchronous exact search on main thread | Cooperative fallback in browser; same planner |
| Activation | Wait for plan then highlight | Highlight immediately, overlap exact search |
| Pixi frame | Rebuild tabletop and 20 slots | Rebuild only changed keys; transforms for clear |
| Idle Pixi | Finite RAF, no intended loop | No RAF/draw unless content invalidated |
| Viewport event | Write each event | Write only when rounded height changes |
| Same-size observer | Resize + draw | No resize/draw |
| Debug | Remote console tooling | Local, opt-in snapshot and warning |

![Retained rendering](../retained-rendering.svg)

## Verification and device workflow

- [ ] CI lint/unit/build and browser results linked in PR.
- [ ] Confirm identical actual move outcomes against baseline and existing oracle. No tray policy, scoring or resolver changes.
- [ ] On affected Safari/iPhone, Redmi and desktop, open same saved/fixture board with debug off for baseline/candidate measurements; compare idle/active battery/heat over matched sessions.
- [ ] For diagnostic comparison, open `?debug=1`, expand Performance debug, wait for settled board, Snapshot or Start idle observation, then Check idle observation after 60 seconds without interacting. Copy report. Repeat with `?debug=1&renderer=pixi`, and explicit legacy `?debug=1&speculation=1` only if desired. Old legacy mode can consume significant CPU. Report values are application-owned counts and elapsed-time proxies, not hardware CPU or energy.
- [ ] Test screen lock, background switching, pending long move, resume, game over, reduced motion and offline update. Verify no lost/double moves. A full reload before commit still follows existing persistence boundary (pending move not durable).
- [ ] Verify artwork and timing visually on actual hardware; clear-only/no-match, multi-flavor catalyst and late plan cases. Compare Pixi dirty counters and visible output.

## Remaining work / trade-offs

The explicit legacy speculation option retains prior policy; no bounded speculative policy introduced. Actual search remains exact and unbounded; termination on hide may repeat work. Worker error falls back cooperatively but does not retry worker startup in this batch. A running browser fallback quantum cannot be interrupted mid-JavaScript; hide stops subsequent slices. Pixi initialization already in flight may finish while hidden; no application draw while suspended. Browser-managed CSS/GPU work is not measured/proven zero. No context restoration retry or SW lifecycle change. Debug reports are bounded by issue count; per-code aggregation and explicit snapshot are not a full telemetry platform. No weighted generator, exact-search pruning, render quality or persistence schema changes. The debug overlay may itself affect compositing; measure with debug off as well.

Rollback: revert batch; existing game storage keys and deterministic certified generation are unchanged. Keep this evidence entry even if reverted. Individual concerns can be isolated via existing renderer/graphics flags and the legacy speculation comparison; don't interpret one flag as a complete rollback. Append measured outcomes and status transitions below; do not mark parent roadmap items verified until all accepted criteria met.
