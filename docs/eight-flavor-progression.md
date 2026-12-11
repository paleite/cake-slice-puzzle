# Eight-flavor progression

Baseline: [cfbb9c0](https://github.com/paleite/cake-slice-puzzle/tree/cfbb9c06d575b63dd0b67465e4695fa88c3cdfc8). Follow-up to #39 and #40. The maintainer reports that games remain too long and difficult to lose. This is qualitative feedback.

![Progression before and after](eight-flavor-progression.svg)

## Decision

Unlock 4/5/6 flavors at 5/10/15 completed cakes; append vanilla at 65 and red velvet at 110. Retain the 45% repeat bias, existing 2–3 then 2–4 normal slice quantities, 20 board slots, 3 tray plates, 6 slices per cake, one bomb per ten charges, and unlimited strict certification including emergency cakes. No adaptive difficulty. Existing trays are not regenerated. Flavor identity is independent of plate capacity; preserve the six-slice game-over art.

![Vanilla slice](../src/assets/cake/vanilla.svg) ![Red velvet slice](../src/assets/cake/red-velvet.svg)

These standalone SVG assets are not screenshots. The active SVG and native Pixi artwork share material and topping geometry definitions. The optional two-flavor flight atlas retains its existing geometric fallback for other flavors.

## Evidence and limitations

Exploratory simulations ran the fetched domain source with TypeScript annotations removed and experimental progression substitutions, not the regular Vitest environment. Seeds 61–68: 480 placements maximum; 80% and 90% greedy strategies (otherwise random legal placement). The greedy heuristic ranks possible clears, immediate clears, matching types and matching counts. Bombs are spent when three or fewer slots are empty; actual resolver search stopped at 100,000 yields in the harness (not a production limit). Extra flavor IDs were placeholders ordered after the existing six, so final art IDs can change tie-breaks and exact trajectories. No human timing or device latency was measured.

| Configuration | Loss | Reached cap | Compute stop |
| --- | ---: | ---: | ---: |
| Current 6 | 1/16 | 14/16 | 1/16 |
| Accelerated 6 | 6/16 | 10/16 | 0 |
| 7 at 35 | 12/16 | 1/16 | 3/16 |
| 8 at 35/55 | 16/16 | 0 | 0 |
| 9 at 35/55/75 | 16/16 | 0 | 0 |
| 10 at 35/55/75/100 | 16/16 | 0 | 0 |

Independent calibration seeds 81–88, 8 games per player strength and profile, 480-placement cap. All profiles accelerate existing unlocks.

| Seventh/eighth milestones | 80% greedy losses | 90% greedy losses | 100% greedy losses |
| --- | ---: | ---: | ---: |
| 35/55 | 8/8 | 8/8 | 8/8 |
| 45/70 | 7/8 | 8/8 | 7/8 |
| 55/90 | 7/8 | 8/8 | 8/8 |
| **65/110** | **7/8** | **8/8** | **8/8** |

Selected 65/110 raw placements by seed:

- 80%: 195, 250, 99 (compute stop before flavor seven), 156, 153, 270, 197, 273. Median completed loss 197.
- 90%: 253, 186, 228, 270, 138, 251, 287, 201. Median 239.5.
- 100%: 398, 369, 255, 315, 368, 249, 342, 273. Median 328.5.

At an assumed 5 seconds per move, these medians imply 16.4 / 20.0 / 27.4 minutes, not measured durations. 23/24 lost; 1 computational stop; 3 emergency refills (all in the 100% greedy group), no bombs earned or spent in these selected runs. Small samples and shared starting seeds do not establish population rates. Full-strength greedy is not an optimal human or certificate-following player. Earlier quantity/bias experiments were inconclusive; forced distinct four-slice plates frequently hit the search limit. Do not claim exact runtime improvement.

## Invariants and verification

Eight flavors use 24 bits at three bits per flavor. The legal composition count including empty increases from 924 to 3,003; the packed metadata cache's theoretical bound changes accordingly. The preview cache remains capped at 48 entries. No new dependencies, background work, animation loops or workflow changes. Verify all compositions encode uniquely, count conservation, actual new-flavor double clear, seeded unlock boundaries, certification, save round-trip, SVG complete cake and Pixi topping geometry. Existing tests and CI must pass. Post-implementation paired-seed measurement with final IDs and device acceptance remain pending. Human acceptance: visibility at small mobile board sizes, color-vision distinguishability, flight animations, SVG/Pixi and offline refresh, existing save continuation.

## Rollout and rollback

Apply on the next refill to existing games; no save or high-score reset in forward deployment. Existing six-flavor saves remain valid. New saves containing vanilla/red-velvet are **not readable by the old six-flavor schema**; reverting after new flavors appear may discard the active game (separate high score remains). Document before rollback; do not silently translate flavor identity. High scores across difficulties are not directly comparable. No performance roadmap item marked complete. See TRAY-04/TRAY-05 and RES-07/RES-08 in [computation](performance/computation.md).
