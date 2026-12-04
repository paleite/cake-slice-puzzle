# Performance engineering roadmap

**Living document, not a delivery commitment.** The objective is to reduce energy consumption and unnecessary work while preserving exact gameplay, visual identity and responsive interaction. Implement and measure individual items in small PRs; do not treat this document as authorization to implement everything.

Baseline: [29fdab4](https://github.com/paleite/cake-slice-puzzle/tree/29fdab495dd07b87c92a26afe45ec49b5b2e6e94) (2026-11-30). Source paths and existing behavior refer to that revision until an item's evidence is updated. The reported battery drain and Redmi rendering failures are observations, not proof of a shared cause.

## Operating instructions

Each item has an immutable ID, priority, status, explanation, trade-offs, nested acceptance checklist and an evidence/decision field. Maintain the ID even when moving, splitting, rejecting or reverting an item. New items get new IDs; use suffixes for children (e.g. RES-01.a). Link prerequisites rather than duplicating tasks. Checkboxes represent completed and verified acceptance work, not intent or code written. A parent checkbox is checked only when its accepted scope has been implemented and verified; explicitly mark intentionally excluded subitems as rejected/deferred instead of silently checking them. Never delete an unsuccessful experiment.

| Status | Meaning |
| --- | --- |
| BACKLOG | Candidate, not yet investigated in depth |
| INVESTIGATING | Evidence being gathered |
| PLANNED | Design and acceptance criteria proposed/accepted for implementation |
| IN PROGRESS | Active PR |
| EXPERIMENTAL | Implemented behind an option; evaluation incomplete |
| VERIFIED | Accepted and measured against stated criteria |
| REVERTED | Previously implemented, subsequently undone |
| REJECTED | Evaluated and deliberately not adopted |
| DEFERRED | Not currently justified or blocked |
| SUPERSEDED | Replaced by a referenced item |

A reverted item remains unchecked at the parent level, with the old verified outcome recorded in history; reset currently invalid acceptance checks, preserving prior results in history. A rejected or superseded item is not a failure to complete the roadmap. Keep append-only dated decisions with rationale, baseline/candidate revisions, PRs, configurations, metrics, regressions, and rollback or replacement links. Do not equate merged with verified. Mark evidence as **source-confirmed**, **measured (environment)** or **hypothesis**. Record unknowns explicitly.

| Priority | Interpretation |
| --- | --- |
| P0 | Necessary correctness/resource lifecycle or evidence to address reported drain |
| P1 | High-value optimization preserving gameplay/visual quality, after its prerequisites |
| P2 | Conditional optimization with more complexity, UX or graphics trade-offs |
| P3 | Exploratory, only if measurements justify |

Priority considers expected benefit, evidence, engineering effort, risk and dependencies. It is not a schedule; an inexpensive independent P1 can precede a blocked P0. Reprioritize based on measurements. No battery-saving percentages without measurements.

## Baseline and constraints

- [Production CI benchmark](https://github.com/paleite/cake-slice-puzzle/actions/runs/46341939930/job/141595382969): 16,872 actual resolutions, 982,513 visited states, mean 0.726 ms, maximum 2,084 ms, maximum visited states 102,628. Node CI workload, not phone or total speculation cost. 160 tests passed. Reproduce on a fixed runner before comparing.
- Same CI tray comparison, 30 paired seeds: original random vs certified generation observed unavoidable losses 5 vs 1 (not population rates); crowded-board refill timing median 0.748 ms, p95 23.564 ms, max 58.240 ms in that sample. Do not infer the maximum possible refill time.
- Source-confirmed: worker schedules hypothetical eligible placements on load/game/selection changes; 4 ms/256-iteration quanta yield but do not cap total work. No visibility policy. Active exact frontier not bounded by retention limits. Refill policy 8 candidates x 30,000 charged iterations, not a CPU deadline. Pixi uses on-demand RAF but rebuilds static and dynamic geometry each presentation frame. SVG hooks terminate and cancel RAF. No infinite React/CSS loop found by source audit; runtime proof still missing.
- Preserve [resolution contract](resolution-contract.md): exact lexicographic board rank and path cost, partial batches, dynamic orthogonal origin connectivity, deterministic replay, scoring, conservation, undo, storage and seeded RNG within an unchanged generator policy. Do not use a heuristic or deadline to silently substitute a worse actual move. A new tray policy intentionally changes RNG outcomes; version and compare it separately.
- Preserve visual intent, accessibility, reduced-motion behavior, touch targets, responsive layout, offline operation and saved progress. Experimental variants must be explicit, reversible and comparable. Don't delete saved games or high scores as a diagnostic step.
- A settled board should eventually have zero application-owned scheduled computation, RAF, animation timers, geometry rebuilds or draw calls. Browser rendering/compositing and OS activity are separate. A hidden page must have no application-owned speculative work; actual pending actions must be safely suspended or resumed without loss/double commit. See lifecycle work below.
- No new dependencies or broad framework migrations solely for optimization. Measure before adding complexity. No production telemetry or polling without an explicit decision.

## Roadmap navigation and suggested PR sequence

| Area | IDs | Initial priority | Suggested scope |
| --- | --- | --- | --- |
| [Measurement and debug diagnostics](performance/measurement.md) | OBS-01–08 | P0 | Baseline/instrumentation first; debug interface can be a separate PR |
| [Demand-driven computation](performance/computation.md) | RES-01–10, TRAY-01–06 | P0/P1 | Lifecycle, actual-only worker, latency masking, tray experiments, exact-search optimization independently |
| [Rendering and React](performance/rendering.md) | PIX-01–07, SVG-01–06, UI-01–05 | P1/P2 | Dirty rendering, stable geometry, clock and effects independently |
| [Browser, storage and infrastructure](performance/infrastructure.md) | LIFE-01–04, WEB-01–06, MEM-01–03 | P0/P1/P2 | Visibility ownership, resize, caching, retained memory |
| [PR protocol](#pull-request-protocol-mandatory) | GOV-01 | P0 | Applies to every future PR, including documentation |
| [Decision ledger](#decision-ledger) | All IDs | Ongoing | Preserve evidence and rejected/reverted options |

Recommended first slices: OBS-01/02/03 (baseline and debug instrumentation), LIFE-01 plus RES-01/02 (lifecycle and default actual-only work), RES-03/04 (activation overlap), TRAY-01/02 then compare candidate policies, PIX-01/02/03, SVG-01/02, WEB-01/02. Do not wait for every measurement feature to finish before fixing a demonstrated lifecycle defect. Capture a baseline first whenever practical.

## Pull request protocol (mandatory)

- [ ] **GOV-01 · P0 · PLANNED — Enforce the performance roadmap workflow.** This documentation PR establishes the protocol; ongoing adherence is not verified by merely adding a template.
  - [ ] Each PR references roadmap IDs (or states why none apply), explains its scope and explicitly lists out-of-scope work.
  - [ ] Each PR description has its **own nested checklists**: implementation tasks, automated verification, device/visual verification, documentation, rollout and rollback. Mark only evidence-backed completed work. Never substitute the main roadmap checklist for the PR checklist.
  - [ ] **Problem and evidence:** describe user-visible symptom, baseline source paths/commit, measured behavior or hypothesis, conditions and reproduction. Explain why the current implementation was originally useful.
  - [ ] **Cause:** explain the mechanism, ownership, scheduling or allocation; distinguish confirmed facts from inference. Include a before diagram when it aids understanding.
  - [ ] **Solution:** explain how the new approach works, changed data/control flow, invariants, explicit failure behavior and preserved behavior. Include after diagram, animation frames or equivalent visual evidence where useful. Use repository-local SVG files embedded via Markdown images in docs; in PR descriptions link/embed using immutable commit-pinned raw GitHub URLs and meaningful alt text (raw inline SVG is sanitized). Provide text equivalents and link source diagrams. For documentation-only PRs describe missing documentation and how it is addressed; mark runtime-only fields N/A with rationale.
  - [ ] **Trade-offs and alternatives:** describe expected benefit, latency/quality/gameplay/memory/complexity costs, risks, rejected alternatives and why chosen. Label expected gains unmeasured until measured.
  - [ ] **Verification:** include exact commands, CI links, before/after metrics under matched workloads, test cases and debug invariants with expected results. State which browser/device checks are pending. Include screenshots or short before/after examples for perceptible changes. Do not claim a green check before observing it.
  - [ ] **Rollout and rollback:** mention flags/defaults, storage compatibility, cache behavior, reproducible diagnostic links and revert plan; update item status and append decision evidence. A failed trial must remain in the roadmap even after code is reverted.
  - [ ] Review the PR checklist against the acceptance criteria and current main before merging; distinguish verification in CI from actual affected-device verification.

The [PR template](../.github/pull_request_template.md) is the default structure for all PRs. Keep it aligned with this protocol. The template is a scaffold, not a replacement for detailed explanations. If a PR is unrelated to performance, mark performance-specific metrics N/A, but still explain the problem, cause, solution, trade-offs and relevant verification.

## Decision ledger

Append entries here or link to a dated evidence file in `performance/evidence/`. Template: date | ID | status transition | revision/PR | environment/configuration | findings/metrics | reason, risks and next step. Keep failed attempts and original baselines.

| Date | ID | Decision / evidence |
| --- | --- | --- |
| 2026-12-01 | OBS-01, RES-01, PIX-01 | Source audit at 29fdab4: unbounded speculation and full Pixi geometry rebuild confirmed; actual energy distribution unknown. CI benchmark above. No optimization applied. |
| 2026-12-01 | RES-03, TRAY-02 | Proposed demand-driven exact resolution with immediate component activation and board-aware weighted generation. Neither proposed policy is implemented or validated yet. |
| 2026-12-01 | OBS-03 | Proposed opt-in `debug=1` browser feedback, bounded invariant reports and export; no debug runtime implemented by this documentation change. |

Prior completed work is not retroactively called a performance win: [diagnostic matrix](diagnostic-matrix.md) exists (PR #26), [activation wave](activation-wave.md) exists (PR #24/#27), and [Pixi experiment](experimental-pixi-renderer.md) exists (PR #21–23). Their effects on battery remain unmeasured. Switching the board to Pixi did not resolve the reported Redmi blackout, including in combination with other diagnostics; keep this negative result rather than repeatedly assuming SVG board rendering is the sole cause.

### 2026-12-01 grouped implementation

[Demand-driven and idle-work batch](performance/evidence/2026-12-01-demand-driven.md) tracks implemented subscopes, tests, remaining acceptance work and rollback. Parent items stay EXPERIMENTAL until full criteria and verification are satisfied. Independent optimizations share one reviewable PR; weighted tray policy, exact search algorithm changes and graphics quality changes remain separate hypotheses.

### Android compatibility direction

See [Android rendering and queued gameplay](android-rendering-and-queue.md) for the ranked evidence and two stacked PRs. Desktop Chrome Performance and React Profiler were reported healthy by the maintainer; service-worker CPU and React render-loop investigations are closed as primary hypotheses (not a proof of absence on every device). WEB-03 remains an independent deferred offline/version-consistency concern. Focus on the Water Sort-inspired fixed shell, native background composition and retained renderer, with two playable profiles rather than a player-facing matrix. Actual Android compatibility remains unverified.

### Service-worker reload investigation

WEB-03 reopened for unexpected document reloads, not CPU use. Maintainer confirmed normal gameplay with registration/reload handling disabled. See [the implementation plan and manual acceptance](service-worker-session-lifecycle.md). Adoption of native registration and Workbox waiting/app-shell behavior is independent of renderer and queue changes. Device validation remains outstanding.

### Queued gameplay

The second stacked PR implements QUE-01–03 in [the Android and queue plan](android-rendering-and-queue.md) with deferred validation, sequential exact execution and independent input. Queue work is not speculative computation. See QUE-04 for acceptance. Concurrent visual execution is deliberately not included in this batch.

### Responsive composition (PR #18)

Rebuilt the [responsive layout](responsive-layout.md) on the current fixed-viewport renderer and queue architecture. LAYOUT-01–04 implemented; LAYOUT-05 remains pending actual visual and device validation. The old Playwright CI is intentionally not restored. Existing strict lint, Vitest, build and generated service-worker policy remain the automated gate.

### Performance recording and source audit

See [session recording and audit](performance/session-recording.md). PERF-01–06 implement the in-memory switch/clipboard recorder and bounded speculation completion markers. Supersedes the prior live debug panel and sessionStorage report portions of OBS-02/03/04; historical evidence remains. PERF-07 requires actual desktop/phone data and paired battery observations. No measured bottleneck ranking or energy reduction claimed.

### Illustrated flight sprite experiment

PIX-07 experimental opt-in `?flightSprites=1`: [plan and extracted atlas](performance/flight-sprite-experiment.md). Two illustrated flavors only, procedural reference retained. The iPhone session identifies flight geometry as a measured but limited portion of frame preparation. No measured A/B result yet. Default rendering unchanged.

### Flight atlas calibration

PIX-07: [projection and angular sampling calibration](performance/flight-atlas-calibration.md). Independent model: 62 directed edges, 4,464 conservative angle trajectories and 200,880 poses, actual application-source benchmark added. Fixed-center view has a persistent perspective error even at continuous angle. No new atlas or default changes; visual/device acceptance remains pending.
