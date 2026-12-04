# Android rendering baseline and queued gameplay

Status: implemented in two stacked PRs; rendering PR #30 passed automated CI. Queue acceptance and real Android checks outstanding. Reference Water Sort [f91126c](https://github.com/paleite/water-sort-puzzle/tree/f91126cb17601f01ad332fca7653739c6272dc19); Cake Slice baseline [5175e07](https://github.com/paleite/cake-slice-puzzle/tree/5175e072244e84647006bcbd63bd16b97224ef06).

## Evidence and diagnosis

The affected Redmi could display plain HTML; the normal game flickered and went black. Removing the board did not prevent blackouts. Pixi-only board replacement still blacked out; in private browsing it sometimes worked with intermittent partial rendering. Compatible graphics changed the symptom to missing horizontal regions/blocks rather than curing it. No motion, no speculation, no gradients/patterns and split SVG did not individually solve it. Desktop React DevTools and Chrome performance profiles were reported healthy by the maintainer. Those profiles were not supplied here as artifacts; treat the observation as reported, not an independent hardware measurement.

| Priority | Candidate | Evidence / limitation |
| --- | --- | --- |
| High | Shared page composition, fixed translucent repeated SVG overlay, live tray art, raster/filter surfaces | All board variants shared surrounding composition; noBoard still fails. Filter changes alter corruption. No individual layer confirmed causal. |
| Medium | Viewport/compositing interactions, nested stacking contexts and multiple surfaces | Existing Cake shell uses JS visualViewport events and fixed background overlay; Water Sort uses fixed CSS viewport and isolated canvas. Not proof of a driver defect. |
| Medium | Android GPU/browser raster or texture/compositor defect | Partial black regions and flicker are consistent; exact device/driver/browser not established. Water Sort works on reported device. |
| Lower | Board SVG alone, SVG gradients or patterns alone, animation alone | Board removal, Pixi, split and individual flags failed. May contribute in combination, not necessary alone. |
| Deprioritized | React infinite rerender, speculative worker CPU, service worker CPU | Desktop profiling looked good; noMotion/noSpeculation failed; plain HTML works. Default actual-only worker and explicit suspension already implemented. No evidence of service worker CPU as primary cause. |
| Separate | Cache/version consistency | Normal/private differences may be cache or browser state. Not evidence of continuous CPU or explanation of corrupted pixels. Keep offline behavior; no SW rewrite for this task. |

## PR A — Adopt the proven composition pattern

![Old and new composition](android-composition.svg)

Water Sort source: [background palette](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/lib/water-sort/presentation/backgrounds.ts), [fixed shell and board CSS](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/components/water-sort/water-sort.module.css), [renderer owner and texture cache](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/lib/water-sort/rendering/pixi-board-renderer.ts). Water Sort keeps native CSS layered backgrounds and cached artwork, one board canvas and separate accessible DOM input. Its animations and game logic remain intact. Do not copy its continuous ticker or shader implementation unnecessarily; Cake already has finite on-demand frames and retained Pixi geometry.

- [x] AND-01 Stable complete profile
  - [x] Fixed 100dvh shell, no JavaScript viewport sync by default, native CSS layered pastel backgrounds instead of fullscreen translucent repeating SVG.
  - [x] Use existing single retained Pixi canvas as default; board isolation and explicit stacking, accessible hit targets, unchanged presentation phases.
  - [x] Static tray and hero previews use isolated cached SVG image sources (not live SVG DOM), native CSS tray surface. SVG image decoding still occurs; this is not a pre-baked PNG atlas. Preserve colors, shapes and slice toppings; Pixi board has simpler shading and background differs from the original bakery pattern.
  - [x] Retain complete original profile via `?profile=legacy`, with original background, live SVG artwork and viewport fallback. Do not force GPU fallback if device compositor itself fails; provide link to previous rendering on explicit WebGL failure.
- [x] AND-02 Retire player-facing matrix and cycler
  - [x] Standalone settings page has new/previous playable profiles and optional debug; no numbered cycles or feature checkboxes. Historical direct flags remain available for engineering and existing regression tests, not normal player workflow.
  - [x] Keep same saves, high score, exact resolution and certified tray policy; no storage or SW migration.
- [ ] AND-03 Verification
  - [x] Author browser checks for profile composition, isolated images, exact result, responsive sizes and save compatibility; retain old automated configurations.
  - [x] PR #30 [unit/build](https://github.com/paleite/cake-slice-puzzle/actions/runs/47225501421), [browser](https://github.com/paleite/cake-slice-puzzle/actions/runs/47225501442), [advisory lint](https://github.com/paleite/cake-slice-puzzle/actions/runs/47225501524) passed.
  - [ ] Actual device visual checks; verify normal game on Redmi in normal browsing over multiple moves and a refill. Ask tester to play normally, optionally compare previous profile only if failure. No guarantee that the composition change fixes an unknown browser/GPU defect.

## PR B — FIFO command intake with deferred validation

![Queue and deferred validation](placement-queue.svg)

Water Sort [interaction](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/lib/water-sort/machine/interaction.ts), [presentation scheduler](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/lib/water-sort/animation/presentation-scheduler.ts), [game board](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/components/water-sort/game-board.tsx) separate applied moves from visual presentation and schedule dependencies for overlapping pours. Cake differs: exhaustive resolution can affect multiple connected plates, and future destination legality is unknown. Use a simple FIFO with deferred execution-time validation, not Water Sort's immediate logical validation or concurrent animations. Initially execute/present one command at a time; input remains independent of both. No speculative state or predictive validation.

- [x] QUE-01 Command model
  - [x] Immutable plate ID + target slot ID. Reserve plate by ID, never by tray index. At most one command for each unconsumed plate; bounded naturally by current visible tray. No destination reservations that reject a second command targeting the same slot.
  - [x] Accept any known destination while a predecessor is pending/presenting/queued, even visually or logically occupied. When idle, keep ordinary empty-slot affordance. Validate actual tray identity and occupancy only when command reaches head after predecessor resolution/presentation.
- [x] QUE-02 Sequential drain and ownership
  - [x] Single synchronous pump advances FIFO only while no pending actual request or presentation. Reentrancy guard handles trivial/no-motion synchronous commits. Invalid head releases reservation and continues; no score/history/RNG mutations. Exact resolver and atomic refill unchanged. No polling.
  - [x] Pending actual request identity/generation protects stale results; restart clears queue and pending; undo unavailable while active/queued. Hidden page pauses drain; existing worker suspension retains pending move; resume drains when eligible. Queue transient, not persisted; committed state remains durable. Game over clears invalid remaining commands.
- [x] QUE-03 Feedback
  - [x] Show queued plate reservations and numbered destination markers, select next unreserved visible plate automatically; allow selecting another unreserved plate. Only valid current-tray identity may enter queue; invalid destination at execution gives visible and accessible brief feedback and releases plate. No duplicate plate consumption. Repeated destinations allowed.
  - [x] Keep tray refill and board presentation coherent; do not expose future tray until previous presentation ends. Existing animation/score order remains exact. Reduced motion drains without fixed visual delay.
- [ ] QUE-04 Verification
  - [ ] Test occupied target clears before head executes, occupied target stays occupied (reject then continue), duplicate plate attempts, same target twice, FIFO, exact outcome vs sequential input, pending worker/hidden/resume/restart/stale reply, undo, refill, game over and no-motion.
  - [ ] Manual browser test rapid real clicks while prior animation runs, visible queue markers, queued occupied slots not disabled, rejection releases plate, exact final state. One rendering PR then one stacked queue PR; queue PR targets rendering branch until first merge, then retarget main if GitHub does not automatically do so.

Trade-off: queue eliminates input throttling, not the underlying animation duration. Sequential presentation is deliberately conservative; overlapping disjoint moves or animation handoffs are future work requiring explicit affected-slot dependencies. Do not infer safety from disjoint placement destinations alone.

## Queue implementation notes

The store owns a synchronous reentrancy-guarded pump, not the renderer. The pending placement owns the worker request; queued commands carry no future board state. Intake checks visible plate identity, reservation and slot identity only. While active, every existing board hit target is enabled when an unreserved plate is selected. An invalid queued destination releases its plate and yields a bounded visible/accessible message. The queue is transient (like presentation): reload restores committed state only. Hide retains queue and pending request; resume executes exactly once. Undo is disabled until queue and presentation drain; restart clears them. The visible tray deliberately stays on the current set until presentation ends, preventing queuing a not-yet-revealed refill.

PR #30 has merged and PR #31 targets main. The Playwright workflow and test files are retired by maintainer request; historical passing runs remain evidence for their original revisions. One CI workflow installs dependencies once, runs strict ESLint, Vitest and the production build, and deploys only on main. Real-browser input and rendering acceptance remains manual.

Remaining: real Android compatibility and visual feel, full manual verification. No concurrent disjoint animations, queue cancellation UI, or automatic retargeting of rejected commands in this initial scope.
