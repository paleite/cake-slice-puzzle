# Earned rescue bombs

Decision record for [PR #39](https://github.com/paleite/cake-slice-puzzle/pull/39). Baseline: [9522ca1](https://github.com/paleite/cake-slice-puzzle/tree/9522ca189ea6f47a8e8dfceb4d342be1b2580c36). The maintainer reports that an experienced player rarely loses and the difficulty plateaus. This is qualitative feedback, not a measured session-duration distribution.

![Refill policy and bomb lifecycle](earned-bombs.svg)

## Economy adjustment — 2026-12-11

After the initial rollout, the maintainer reports that losing is still too difficult. The inventory limit changes from two bombs to one and the exchange rate from five to ten charges. The total persisted charge range remains 0–10; retain raw charges across the update (five old charges become half a new bomb, ten become one). Combo rewards, certification hierarchy, score, blast, progression and final game-over behavior are unchanged. The change is not a measured difficulty improvement; further calibration is separate.

## Domain contract

- Total stored charges are bounded to 0–10. Ten charges make one bomb (maximum one); a double earns 1, triple 3, and four or more clears 5, once per resolved placement. Discard excess. Legacy saves lacking the optional field mean zero.
- Detonation is legal only in a live game, with an earned bomb and at least one occupied target or orthogonal neighbor. Consume ten charges, clear those slots, and preserve score, cake count, tray and random seed. No secondary reward or resolution is triggered.
- A full board is terminal, regardless of inventory. No automatic spending or game-over continuation. Undo restores prior domain state; restart begins with no charges.
- Bomb selection is transient; a new plate selection cancels it. The store rejects activation while a placement, presentation or queued command is outstanding. Existing FIFO remains unchanged.

## Refill certificate

Normal generation uses the existing fixed difficulty function and seeded candidate stream. Search at most eight normal candidates, each with a 30,000-yield budget. If none is certified, an owned bomb supplies a constructive witness: the interior c1 footprint leaves at least five empty slots, allowing three distinct placements with at least two empty slots remaining. The generator does not consume inventory. If no legal bomb witness is available, replace the first candidate's minimum necessary number of plates with homogeneous six-slice cakes, placed first. With e free slots and tray size three, max(0, 4 − e) such cakes suffice: each clears immediately without losing a free slot, and each remaining plate uses at most one slot. Keep the advanced seed. A bomb-independent search remains distinct from a bomb-aware generation result. Cache identity includes pre-resolution charges as they affect the refill result.

The budget limits search iterations, not resolver wall time or hardware energy. Complete rescue cakes retain normal scoring and may sustain congested boards if repeated; measure this before declaring the difficulty solved. This PR does not include a constrained ordinary-looking rescue search or a calibrated new progression curve.

## Visual behavior and manual acceptance

The original chocolate/frosting SVG asset and ten charge segments sit in the HUD. Selecting a bomb highlights valid target slots. Destroyed occupied slots show a 360 ms burst and 440 ms ring, implemented as finite CSS overlays shared by SVG and Pixi. Reduced-motion disables the effect. This is source-described behavior, not a screenshot of a tested device.

- Test HUD size and tap targets on phone portrait/landscape; test active, empty, full and partial inventory.
- Earn a combo, spend a bomb on an interior, edge and corner target; check that only occupied cells in the cross disappear, no score changes, and empty-only targets do not consume a bomb.
- Queue placements, confirm bombs cannot interrupt them, then spend a bomb when settled. Undo, reload and restart; compare inventory and board.
- Fill the board while holding a bomb; verify the original final game-over screen and no continuation.
- Verify stable Pixi and legacy SVG/split profiles, reduced motion, offline reload and affected Android devices. No new browser CI.

## Verification and next steps

[CI run 48662743112](https://github.com/paleite/cake-slice-puzzle/actions/runs/48662743112) on code revision `6051f3f` passed strict ESLint, Vitest, TypeScript/production build and generated service-worker verification. Manual device checks and matched bomb-aware difficulty calibration are outstanding. Existing comparison test distinguishes bomb-assisted witness replay from ordinary play, but does not model strategic bomb use over full human-like sessions.

Roadmap TRAY-03 and TRAY-04: constructive assistance implemented in part; comparative calibration remains pending. RES-06: refill key now includes charge state, no cache capacity changes. QUE-02: preserve current FIFO ownership. No performance item is declared completed. Future paired-seed experiments should report normal/bomb/emergency certificates, per-refill and per-game rescue rates, consecutive rescue runs, bombs earned/spent/discarded, survival moves by strategy, latency distributions and human session duration. Avoid expanding routine CI with exhaustive calibration.

## Rollout / rollback

Default-enabled with no new dependencies or workflows. Existing saves and high score remain; prior high scores are not necessarily comparable. Older code ignores the optional field when loading, so reverting loses bomb inventory on the next save and may leave a six-slice emergency plate in the saved tray (valid existing plate capacity). No forced reload or service-worker lifecycle change. Revert the feature commits if needed; preserve this decision record and observed results. No versioned difficulty migration has been agreed.
