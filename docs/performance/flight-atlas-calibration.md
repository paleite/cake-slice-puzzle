# Flight atlas calibration (PIX-07)

Baseline [11c967b](https://github.com/paleite/cake-slice-puzzle/tree/11c967b602b25410f76c45935739677f30afdc8a) and [four-view concept experiment](flight-sprite-experiment.md). Maintainer reports the illustrated rotation is too coarse. Determine required sampling from the actual presentation geometry before generating assets.

![Angular sampling and perspective error](flight-atlas-calibration.svg)

## Method and contract

- [x] Share existing spin, easing, lift, angle selection and wedge anchor functions between the renderer and benchmark. No change to motion policy, timing, artwork, flag, default renderer or game rules.
- [x] Sample every directed orthogonal edge from SLOT_LAYOUT/getAdjacentSlotIds (62), including front/back and both sides of the perspective camera. Use all six relative wedge offsets at source, and all target offsets for all possible reference-donor directions. This is a conservative geometric superset of multi-donor trajectories, not enumeration of reachable game states. 4,464 trajectories, 45 poses per trajectory at ideal 120 Hz plus exact endpoint (200,880 poses). Subsample for ideal 60 Hz. Existing spin policy can produce ±390° (1625°/s at peak smoothstep derivative); it is not capped at 360°.
- [x] For each candidate 4, 12, 24, 36, 48, 72, 96, 120, 144, 180, 240, 360, 720, compare corresponding 34 body vertices: sampled 60° sector arc (4° chord spacing) and axis at bottom/top. Use actual createCakeGeometry, createObjectProjection, sectorBoundary, continuous flight anchor, flight motion and cyclic nearest-frame selection.
- [x] **A: angle-only** — exact local camera perspective, quantized angle, align the quantized frame's registered wedge-center anchor with the continuous moving anchor. This isolates angular quantization; it is an ideal geometry reference, not an implementation of a single reusable fixed-camera atlas.
- [x] **B: fixed view** — ideal center-board atlas rendered at z=0 with same registered anchor. Translate to continuous anchor and multiply by the local/reference anchor scale ratio. No actual concept PNG is used. Even at continuous angle, position-dependent perspective and lift change shape. This is a separate error source, not a rigorous lower bound for all possible camera approximations.
- [x] Report maximum corresponding point displacement per pose, distribution (p95/p99/max), endpoint error, and largest change in residual vector between successive poses (extra motion attributable to quantization, excluding true flight motion). 60 and 120 Hz cadences assume no missed frames; real frame intervals vary.
- [x] Compare projected body convex hulls with polygon intersection-over-union (IoU). A 60° extruded sector is convex; projected sampled top/bottom vertices describe its approximate silhouette. Use deterministic every-12th trajectory/every-ninth pose subset (1,860 samples). IoU is geometric area overlap, not raster/image similarity. Toppings, outlines, antialiasing, visibility/material discontinuities and exact texel coverage are not measured.
- [x] Scale from board-viewBox units to backing-buffer pixels using board CSS width × Pixi resolution / BOARD_VIEWBOX.width (current Pixi resolution capped at 2). Assumes isotropic stage scale; tiny rounding differences excluded. These widths describe the **actual board**, not the device viewport.
- [x] Report sampled body tile lower-size estimate: symmetric center-anchor extent × max perspective scale ratio × board-to-buffer scale, plus two pixels padding on each side. Round to multiples of 32 for illustrative memory estimate; include six flavors, RGBA8 without mips, packing overhead or CPU copies. Decoration and actual raster output need separate extent verification.
- [x] Run full source-importing sweep in [CI run 47443303106](https://github.com/paleite/cake-slice-puzzle/actions/runs/47443303106). All sampled counts, thresholds, distributions and silhouette results agree with the independent numerical calculation to the published precision; full calibration file took 30.636 s. Strict lint, Vitest, production build and generated worker policy all passed on commit 235e912.
- [x] Keep routine CI fast: every 12th angle pair on all 62 edges (372 trajectories, 16,740 poses), four candidate counts, same projection and sample cadence. Full sweep remains explicitly runnable via the calibration command.
- [ ] Validate actual rendered appearance and device performance before generating production atlas.

## Reproduce

```sh
npm ci
npm run calibrate:flight-atlas
```

The test emits JSON prefixed FLIGHT_ATLAS_CALIBRATION with raw distributions, sample counts, display scenarios, selected candidate counts and texture estimates. It imports the application source. No browser/GPU/dependencies or additional workflow needed. This is offline work only. The initial full sweep ran in CI; routine CI now runs the bounded subset. The command opts into the full sweep using Vitest mode atlas-calibration. Neither runs in the application. Candidate thresholds are engineering starting points, not perceptual guarantees; the sweep is sampled, not an analytical proof over all continuous angles/positions or actual frame timestamps.

## Numerical results (independent calculation and verified application-source benchmark)

The independently executed NumPy/Shapely numerical model and the full repository benchmark agree to the published precision (not a browser measurement). Values in board-viewBox units at the continuous anchor; rounded to 2 decimals. The source benchmark emitted machine-readable distributions in the linked CI log.

| Angular frames | Angle-only max | Angle-only p95 | Fixed-view max | 120 Hz residual jump max | Angular silhouette min |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | 18.75 | 15.91 | 20.55 | 33.89 | 59.44% |
| 12 | 6.41 | 5.42 | 8.53 | 11.96 | 79.66% |
| 24 | 3.21 | 2.73 | 5.38 | 5.80 | 88.19% |
| 36 | 2.14 | 1.84 | 4.48 | 4.18 | 92.41% |
| 48 | 1.59 | 1.35 | 3.93 | 2.75 | 93.89% |
| 72 | 1.07 | 0.92 | 3.47 | 2.07 | 95.81% |
| 96 | 0.80 | 0.68 | 3.29 | 1.48 | 96.87% |
| 120 | 0.64 | 0.55 | 3.10 | 1.26 | 97.40% |
| 144 | 0.54 | 0.45 | 3.05 | 0.92 | 97.82% |
| 180 | 0.43 | 0.37 | 2.95 | 0.85 | 98.24% |
| 240 | 0.32 | 0.27 | 2.89 | 0.59 | 98.76% |
| 360 | 0.21 | 0.18 | 2.81 | 0.42 | 99.14% |
| 720 | 0.11 | 0.09 | 2.75 | 0.18 | 99.59% |

Continuous center-camera approximation max 2.68 / p95 2.24 units even without angle discretization. At 390 CSS px and resolution 2, this is 4.06 backing-buffer pixels worst sampled; at the 850px board cap and resolution 2, 8.84. The angle-only 120-frame candidate gives ~0.97px max positional and ~1.90px extra frame-to-frame change on the 390px board. 240 frames reduces both to <1px on that board. With a 1px positional criterion alone the desktop 850px/2x case needs 360 among the tested candidates; with 1px residual-jump criterion too, 720. An exact continuous source angle lies on the atlas grid at departure/arrival whenever the frame count is divisible by 12 (all starting/ending angles are multiples of 30° in this envelope); perspective and art mismatches can still remain.

| Board CSS width × Pixi resolution | First tested angle-only <=1px positional | First tested also <=1px residual jump (60/120Hz) | Approximate body tile minimum | Rounded body tile |
| --- | ---: | ---: | ---: | ---: |
| 320 × 2 | 96 | 240 | 68 | 96 |
| 390 × 2 | 120 | 240 | 82 | 96 |
| 516 × 1 | 96 | 144 | 56 | 64 |
| 850 × 2 | 360 | 720 | 174 | 192 |

At 390×2, 120×6×96²×4 bytes ≈25.3 MiB; 240×6×96²×4 ≈50.6 MiB. At 850×2, 360×6×192²×4 ≈303.8 MiB; 720 ≈607.5 MiB. These estimates are uncompressed RGBA8 body-only textures, not PNG file size. Additional camera views multiply storage. Use a common geometry/material mask and independent decoration or a retained mesh rather than multiplying full-color atlases blindly.

## Decision and next steps

The four-frame experiment is not a suitable production animation source. Do not generate a huge full-color atlas now: a single fixed camera cannot satisfy the example one-pixel target merely by increasing angular count. Angle-only numbers are useful for choosing a candidate *if* perspective is corrected. Start a phone-focused experiment with a 120-frame candidate (3°) and compare against 240 (1.5°) for stricter smoothness. Explore a retained textured mesh with continuous rotation/projection, or view-aware rendering/masks, so position-dependent geometry does not require many atlas copies. Keep actual frame-time measurements and visual A/B against procedural renderer, including arrival/departure, silhouette/material/decoration registration, memory/texture-size caps and low-end device GPU. Use current performance recording, no new dashboard. The benchmark makes the design trade-off explicit; it does not assert that a one-pixel criterion is necessary or sufficient for visual quality.

No new atlas, rendering change, release or default enablement in this PR.
