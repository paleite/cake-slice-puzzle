# Resolution contract

## Legal transition

A placement activates the matching-flavor component rooted at the incoming slot, recalculated before each transfer beat. A beat has one destination and one flavor; its donors are orthogonally adjacent to that destination and belong to that component at the beginning of the beat. A donor may transfer any positive integer quantity up to its matching slice count, provided the sum of incoming quantities does not exceed free capacity. The destination must already contain the flavor. Empty donors disappear. Complete homogeneous six-slice plates clear before the next beat.

A beat is simultaneous for activation purposes; the individual donor hops are capacity-checked during replay. No new flavor membership can be created, so the matching component can only shrink. Losing origin connectivity ends eligibility for that flavor; neither persistent nor cross-flavor activation is introduced.

## Optimal outcome

Among reachable boards (including the starting board after mandatory clears), maximize lexicographically:

1. cakes cleared;
2. empty slots;
3. sum of squared per-plate flavor counts.

Among equally ranked results, minimize lexicographically:

1. transfer beats (one destination and flavor per beat);
2. individual slice hops;
3. hops into mixed destinations;
4. hops from larger to smaller matching groups;
5. hops into the origin.

The last three criteria use the board at the beginning of the beat. Stable candidate enumeration breaks any remaining tie. None of these preferences restricts legal moves.

The board key excludes plate identifiers and slice ordering, which do not affect future legality or costs. Within a placement, the count of cleared cakes follows from total slice conservation. At the same board, a cheaper prefix dominates a more expensive prefix because future legal moves and additive path costs are identical. Breadth-first layers ensure that a later arrival has strictly more beats. A bound equal to the incumbent's board rank can only prune a node if its existing beat count already equals or exceeds the incumbent's.

## Regression

![Partial transfers preserve the origin relay and permit two mint completions](resolution-partial-transfers.svg)

The incoming plate has two mint slices and its three neighbors contain three, three and four. A maximal inward batch may destroy the origin too early. Collecting three, distributing three to the right, and distributing two downward clears both cakes (500 points).

## Verification and performance

The independent, unpruned test oracle enumerates every nonzero donor allocation within capacity from coordinate-based adjacency and compares both board rank and replay path costs. Synthetic line, T, cross and cyclic layouts supplement seeded gameplay conservation checks.

The preceding standalone count-model benchmark indicated a substantial increase in search work when enabling partial transfers; its timings were not production or device timings. The exact planner has no cutoff. The existing worker and tray-survival work budgets and public plan/replay interfaces are unchanged. Recheck CI stress tests and real-device latency before merging; do not treat a budget-exhausted tray as impossible.

Transfer-driven activation and scoring changes are intentionally out of scope.
