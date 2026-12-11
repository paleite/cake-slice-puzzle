# Demand-driven computation and tray generation

[Roadmap and status rules](../performance-roadmap.md) · [Measurement](measurement.md) · [Lifecycle](infrastructure.md)

## Resolution: preserve exactness, avoid hypothetical work

![Before: speculate on many placements; after: exact actual move overlaps activation and waits at a barrier](resolution-timeline.svg)

Source: `src/store/game-store.ts`, `src/worker/resolution-client.ts`, `src/worker/resolution-scheduler.ts`, `src/worker/resolution.worker.ts`, `src/game/resolution-request.ts`, `src/game/resolver.ts`. Current speculation hides latency but can consume a core while the player is idle. The preferred solution is to eliminate the work, not just make it cheaper. See [exact rules](../resolution-contract.md).

- [ ] **RES-01 · P0 · EXPERIMENTAL — Actual-only resolution by default.** Depends OBS-01 baseline and LIFE-01 ownership design. Current store schedules on load, selection, commit, undo/restart; worker enumerates all eligible tray placements.
  - [ ] Preserve exact planner, replay, trivial-placement fast path, deterministic scoring, current tray policy and undo. Stop default schedule commands; no speculative jobs on load/selection/commit/undo/restart/game over.
  - [ ] Lazily create one worker for actual demand (optionally measure bounded startup-only warmup separately). Keep `noSpeculation=1` backward compatible; experimental speculation explicit opt-in, not silent default.
  - [ ] Keep completed plan reuse only if bounded and proven valid; compare actual-only with/without cache (RES-06). No hidden hypothetical work. No polling/heartbeat when queue empty.
  - [ ] Tests: exact replay equality across seeded moves, partial batches, catalyst cases, final tray, game over; zero speculative starts on idle/rapid selection, worker terminates/sleeps per LIFE policy.
  - Trade-off: cold/uncommon actual move latency may increase; eliminate all hypothetical searches by default. Do not truncate actual exact search.
  - Evidence: source-confirmed speculative trigger paths, CI heavy-tail timings; device measurement pending.

- [ ] **RES-02 · P0 · EXPERIMENTAL — Separate actual request ownership and cancellation.** Depends LIFE-01. Current pending request is guarded at commit; cancel message can be delayed by a running slice; no explicit visibility policy.
  - [ ] Model pending request with generation/request ID, immutable placed board, result state, cancellation and ownership; allow exactly one commit, no stale result can affect a new board.
  - [ ] Make scheduler idle/urgent/suspended/disposed states explicit; single outstanding timer; cancel/clear obsolete timer immediately where possible, cooperative checkpoint or worker termination on hide/restart/dispose; no duplicate command retries.
  - [ ] Test restart during pending resolution, rapid input, late result, error/messageerror, worker replacement, resume and HMR. Count obsolete result delivery separately from invalid commits.
  - [ ] Preserve pending user move during hide, but document reload semantics and persistence boundary; no half-committed game. If suspend by termination, restart exactly same request on resume.
  - Trade-off: termination can lose unfinished work; pause retains memory. Prefer simplest enforceable lifecycle, measure cost.

- [ ] **RES-03 · P0 · EXPERIMENTAL — Mask actual search latency with immediate placement/activation.** Depends RES-01/02 and lifecycle; current wave is certified-plan-driven and starts only after result.
  - [ ] On valid placement immediately show incoming plate and compute cheap per-flavor orthogonal BFS (breadth-first traversal of matching connectivity), not exhaustive moves. Highlight potentially activated components; do not imply every marked plate transfers. Explain semantic change in help/accessibility.
  - [ ] Dispatch exact worker request at placement, not after animation. Keep original stagger/fade timing and meaningful visual feedback; trivial no-transfer cases should not acquire unnecessary fixed delay. Pre-search BFS cannot guarantee actual transferable colors; use neutral/eligible wording and actual plan for subsequent movement.
  - [ ] Gate first rotation on both exact result and relevant activation completion; preserve first rotation/transfer/clear/settle, scores and tray state. Do not replay activation when result arrives. Fast results wait only for required visual phase; slow ones show static pending feedback, not infinite spinner. Reduced motion skips visual minimum but not result gate.
  - [ ] Test immediate/cached/slow/failing worker, no match, matching but no legal transfer, catalyst, multi-flavor, clear-only, hide/resume, cancellation, fade continuity and no duplicate presentation; keep current exact outcome. Report placement-to-feedback/plan/rotation/settled.
  - Trade-off: activation describes potential connectivity rather than certified transfer participation; rare searches outlast the animation. Do not invent a result or fake rotation while waiting. No guarantee of identical pre-result highlights.

- [ ] **RES-04 · P1 · PLANNED — Decouple actual plan readiness from replacement tray readiness where useful.** Current worker reply waits for refill generation; exact move and tray policy have different latency.
  - [ ] Measure plan vs refill spans. If justified, stream certified plan first, start legal transfer presentation while actual refill is computed, gate next tray/input and final persistence on refill; ensure atomic logical commit or versioned transaction with explicit recovery.
  - [ ] Preserve deterministic generation seed, no duplicate refill, no accepting a move on half-resolved board. Handle failure, hide/restart and reduced-motion without lost game. Prefer simpler combined reply if measured latency negligible.
  - Trade-off: overlaps real work with animation but complicates commit semantics; avoid if new tray generator is already inexpensive.

- [ ] **RES-05 · P2 · DEFERRED — Optional bounded speculation as fallback experiment.** Only after actual-only benchmark shows unacceptable latency. Current unbounded approach is not a candidate default.
  - [ ] Selected plate first, likely destinations only, debounce selection; cap total work per board revision (not per selection), iterations, execution proxy, retained states and number of candidates. Distinguish total budget from 4 ms quantum; enforce bounded batch overshoot and cancellation.
  - [ ] Use a duty cycle (e.g. 4 ms work + 36 ms rest as initial experiment, not guarantee of energy saving); urgent work preempts, hidden work stops. No periodic replenishment on idle; no speculative refills by default. No budget cutoff for actual search.
  - [ ] Measure cache hit rate, wasted work, latency tails, energy vs actual-only. Reject if benefit insufficient. Preserve explicit opt-in diagnostic configuration.
  - Trade-off: possible better latency at energy/memory cost; more scheduler complexity. Default should remain actual-only unless evidence supports changing it.

- [ ] **RES-06 · P1 · PLANNED — Bounded completed-plan cache and checkpoint policy.** Existing retention limits bound suspended states/results, not active exact frontier.
  - [ ] Compare no cache, bounded actual-plan cache (useful for undo), and existing checkpoint reuse only if speculation retained. Correct keys include board/origin for planner and RNG/progress/policy for refill; IDs and score owned by actual replay.
  - [ ] Evict obsolete incomplete jobs, release generators/frontiers promptly; separate active exact search from speculative retention. Cap result weight and entries; verify no cache reset loopholes, no stale policy hits, report high-water counts.
  - Trade-off: recomputation vs memory and GC. State count is a proxy, not heap byte bound.

- [ ] **RES-07 · P1 · BACKLOG — Exact resolver profiling and admissible pruning.** Current packed count model, BFS layers and bound already improved correctness/performance; worst case remains heavy-tailed.
  - [ ] Record representative slow fixture and expansion/branching profile; independently benchmark enumeration, masks, bound, key, allocation and replay.
  - [ ] Investigate stronger admissible bounds, component factoring only if legal inter-flavor coupling preserved, dominated-path pruning, ordering promising candidates, early optimality certificate and safe equivalent-state canonicalization. Preserve deterministic tie-breaking and all partial allocations.
  - [ ] Compare exact rank, path-cost vector, deterministic replay and conservation with independent exhaustive oracle and archived counterexamples. Measure p95/p99/max, expanded/visited states and memory; revert any rule drift.
  - Trade-off: algorithmic complexity; pruning correctness must be proved/tested, not inferred from speed. No beam search or greedy substitute for actual optimum.

- [ ] **RES-08 · P2 · BACKLOG — Packed state and allocation optimization.**
  - [ ] Profile array copies, string keys, cost tuples, per-node masks, metadata cache, donor enumeration, sorting/localeCompare and GC; consider compact typed-array/arena, numeric hashing with collision-safe equality, precomputed neighbor masks, reuse scratch space.
  - [ ] Preserve key equality and ownership of immutable retained states; compare memory and performance across engines. Avoid speculative data structures until measured.
  - Trade-off: complexity, memory pooling retention, possible engine-specific regression.

- [ ] **RES-09 · P1 · EXPERIMENTAL — Recover worker failure without blocking main thread.** Current fallback synchronously drains exact search and potentially refill.
  - [ ] Bounded worker restart on startup/error, distinguish request cancellation from failure; cooperative main-thread fallback with cancellable yielding only when unavailable; feature-detect scheduling APIs with portable timer fallback. Maintain exact outcome and visible feedback, no retry loop.
  - [ ] Tests for worker construction/postMessage/error/messageerror failure, pending result ownership, fallback yielding, pause and restart. Main-thread work counters and long-task checks.
  - Trade-off: fallback wall latency increases, but avoids multi-second UI freeze. Do not silently abandon player actions.

- [ ] **RES-10 · P3 · BACKLOG — Alternative exact algorithms and worker transport.**
  - [ ] Evaluate best-first/branch-and-bound or other exact traversal, transfer payload compactness and worker startup warmup only after profiling; compare against oracle and benchmark.
  - [ ] Reject extra worker pools, speculative parallelism, WASM or shared memory unless measured end-to-end benefit exceeds CPU/memory, portability and deployment costs.
  - Trade-off: parallelism often increases total work/energy; shared memory/COOP-COEP may not fit GitHub Pages.

## Tray generation: controlled randomness instead of proof at every opportunity

![Before: certify candidates with full search; after: score accessible flavors and sample weighted trays, with optional critical-board check](tray-generation.svg)

Source: `src/game/generator.ts`, `survivable-generator.ts`, `tray-survival.ts`, `resolution-request.ts`. Current policy checks up to 8 candidate trays with 30,000 charged iterations each; a fallback is already possible, so it is not an unconditional mathematical guarantee. Existing comparison found 5 vs 1 unavoidable losses on 30 paired seeds; preserve this evidence, not the implementation at any cost.

- [ ] **TRAY-01 · P0 · EXPERIMENTAL — Stop speculative refill certification.** Depends RES-01. Only actual exhausted-tray state may generate replacement tray by default.
  - [ ] Remove hypothetical refill search from default execution path; keep current policy for actual refill until candidate policies evaluated. Compare number of refill searches per actual tray, cache hits, latency and logical results.
  - Trade-off: possible visible refill latency; overlap via RES-04 if justified, no rule change.

- [ ] **TRAY-02 · P1 · PLANNED — Deterministic board-aware weighted generator experiment.**
  - [ ] Extract cheap board summary: counts per flavor, empty-slot adjacency, local matching components, recipient capacity, pure plate deficits to six, potential emptied donors, congestion, diversity and current difficulty. Global counts alone can favor inaccessible flavors; weight local actionable opportunities more strongly.
  - [ ] Sample using existing seeded RNG; nonzero baseline chance for allowed flavors, preserve difficulty constraints and valid plate size/repetition; tune assistance with empty slots; don't create illegal or completed initial plates. Define policy version and deterministic fixtures.
  - [ ] Compare simple weighted sampling (C) and hybrid critical-state checks (D) against original random (A) and current certified (B). Do not silently replace generator during measurement.
  - Trade-off: faster and less memory, but probabilistic assistance not proof; may change difficulty, scores and tray distribution. Avoid making game trivially predictable.

- [ ] **TRAY-03 · P1 · PLANNED — Cheap constructive critical-board assistance.**
  - [ ] With ample room use normal/weighted generation (existing proof: empty slots > remaining plates implies a safe sequence with spare slot); with few empty slots increase actionable weights.
  - [ ] Explore constructive one-step witness: e.g. adjacent pure plate needing two matching slices and legal incoming donor, or legal donor-emptying move. Respect exact planner objective, connectivity, capacities and mandatory clear. A heuristic score alone is not a certificate; a one-step witness does not guarantee all three plates survive.
  - [ ] Optional bounded greedy sequence validation for critical state; if unknown, distinguish from impossible. Compare selective exact certification for very crowded boards separately; retain original seeded policy fallback as named option during experiment.
  - Trade-off: extra computation vs lower unavoidable loss; no claim of full-tray guarantee without actual proof.

- [ ] **TRAY-04 · P1 · PLANNED — Paired-seed policy benchmark and gameplay review.** Depends TRAY-02/03.
  - [ ] Use fixed seed corpus (expand beyond 30), congested fixtures at 1/2/3/4+ empty slots, matched play policies (random, greedy, planning), multiple difficulty stages; report confidence/variance and unknown classifications. Compare policies A–D under identical evaluation; independent exact verification offline where feasible.
  - [ ] Measure unavoidable losses/dead trays, unknowns, clears, score/combos, game length, flavor distribution, generation latency median/p95/p99/max, charged iterations, total work per game, memory and actual-device feel.
  - [ ] Before evaluation agree acceptable degradation in unavoidable losses/difficulty and target work reduction using baseline; do not cherry-pick seeds or tune on final holdout. Record sample size, seed corpus, policy version and acceptance decision.
  - Trade-off: expensive offline evaluation is justified to avoid expensive production computation; no universal guarantee from simulation.

- [ ] **TRAY-05 · P1 · BACKLOG — Roll out winning policy independently.** Depends TRAY-04 accepted decision.
  - [ ] Version policy, keep existing saved state schema/seed compatibility (future draws may differ by policy); ensure undo/replay and offline persistence. Explicit comparison flags, deterministic tests and rollback to certified policy.
  - [ ] Validate gameplay feel on device; record accepted trade-off, reject/revert if unfair or no meaningful work benefit.
  - Trade-off: intentional change to random future draws; never mix policy-specific cached refills.

- [ ] **TRAY-06 · P2 · BACKLOG — Optimize exact/limited survival verification if retained.**
  - [ ] Profile repeated options, equivalent tray permutations, state keys, exact resolver work; cache proven outcomes only with correct policy key, strengthen cheap feasibility checks and count all meaningful work.
  - [ ] Do not call budget-exhausted impossible; preserve witness semantics. Benchmark separate from weighted policy changes.
  - Trade-off: maintaining exact proof machinery may not justify complexity if constructive approach wins.

## Decision record

All above are proposed/backlog/deferred; no runtime optimization is implemented in the roadmap PR. The actual-only and weighted policies are independent experiments. Append dated baseline/candidate results and PR/rollback links here or in `evidence/`; never overwrite prior decisions.

## 2026-12-01 grouped implementation

See [batch evidence](evidence/2026-12-01-demand-driven.md). RES-01, RES-02, RES-03, RES-09, TRAY-01 have implementation coverage in this batch (some partial). They remain unchecked pending verification and remaining acceptance criteria; no device-energy claims. Existing prospective descriptions are the original baseline/design, not current runtime claims after this change.

## Eight-flavor progression follow-up

[Decision record and exploratory paired-seed evidence](../eight-flavor-progression.md): TRAY-04/TRAY-05 selected progression with vanilla at 65 and red velvet at 110 cakes. Existing six flavors accelerate to 5/10/15. RES-07/RES-08: packed metadata composition bound expands to 3,003; verify the existing exact representation and monitor actual latency. No roadmap items checked off; human/device verification and post-implementation matched measurement remain pending. Retain previous experimental decisions and limitations.
