# Combo calibration after survivable tray generation

Baseline commit: `994ee01a5db95581a06b0d62fc5e2e2936b55ee5` (PR #15 merged). The two generator variants use the same cake-count progression, 45% repetition bias, exact resolution rules, and paired initial/selection seeds. The baseline calls the ordinary generator; the treatment calls the production survivable generator. Score is not an input to placement selection or difficulty, so the new rewards do not change the simulated sequences.

## Reproduce

```sh
npm ci
npm run test -- --config scripts/combo-statistics.config.ts
```

The benchmark is deliberately opt-in, rather than adding tens of thousands of moves to every CI run. It uses the production TypeScript domain modules. The original observations below were collected by executing those modules with type annotations erased in a JavaScript isolate. Random play uses a uniform slot and tray draw; greedy ranks immediate matching potential; combo chooses the largest actual immediate clear count, retaining the greedy choice on ties. Neither strategic strategy plans distant combo setups. Seeds 1–79 (random, 150 moves), 1–40 (greedy, 200 moves), and 1–36 (combo, 200 moves) are fixed; the counts are observations, not assertions about future versions.

| Strategy | Generator | Moves | Zero | Single | Double | Triple |
|---|---|---:|---:|---:|---:|---:|
| Random | Original | 6604 | 4502 | 1939 | 157 | 6 |
| Random | Filtered | 6754 | 4585 | 1996 | 166 | 7 |
| Greedy | Original | 8000 | 4342 | 3525 | 129 | 4 |
| Greedy | Filtered | 8000 | 4342 | 3525 | 129 | 4 |
| Combo | Original | 7200 | 3888 | 3209 | 103 | 0 |
| Combo | Filtered | 7200 | 3888 | 3209 | 103 | 0 |
| Pooled | Original | 21804 | 12732 | 8673 | 389 | 10 |
| Pooled | Filtered | 21954 | 12815 | 8730 | 398 | 11 |

No quadruple or higher observed. All strategic games reached their cap; random games ended before theirs. Filtered random play had 25 successful replacements and one fallback among 2280 trays (including initial trays), and 58 placements using successfully replaced trays: 34 zero, 19 singles, 4 doubles, one triple. The strategic boards never required survival validation.

The pooled double rate increased from 1.784% to 1.813%, triple from 0.046% to 0.050%. These are small descriptive differences, not evidence of a statistically significant causal effect. Moves within a game are correlated, strategies are simulated rather than representative humans, and the pooled mixture is a design choice. Only 11 triples were observed.

## Reward decision

Use the previously chosen square-root rarity rule: `100 * sqrt(singleCount / comboCount)`. Filtered pooled counts yield 468.34 for a double and 2817.16 for a triple. Round doubles to the nearest 50 and triples to the nearest 100. Keep higher tiers at their previous provisional values because they were not observed.

| Clears per placement | Previous | New |
|---|---:|---:|
| 1 | 100 | 100 |
| 2 | 500 | 450 |
| 3 | 3000 | 2800 |
| 4 | 10000 | 10000 |
| 5 | 30000 | 30000 |
| 6+ | +20000 per additional cake | Unchanged |

Marginal clear events award 100, 350, 2350, 7200, 20000, then 20000 per additional cake. Retrospective reward across the filtered sample decreases from 1,105,000 to 1,082,900 points (2.0%). Existing scores and personal records remain intact; historical values are not retroactively convertible. No changes to progression, generation, resolver ranking, or animation timing.
