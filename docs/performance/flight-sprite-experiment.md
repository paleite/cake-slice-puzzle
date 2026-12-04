# Experimental illustrated flying-slice atlas (PIX-07)

Baseline [897e057](https://github.com/paleite/cake-slice-puzzle/tree/897e057d11a8186bfdc9a8d3c33bdf3bb36c84ac). A recorded 118.096-second iPhone session observed 3,833 ms frame preparation, of which 2,534 ms was slot geometry and 725 ms flight geometry, plus 3,101 ms submission. Worker execution was 77 ms. These are inclusive elapsed times, not hardware CPU/GPU energy. Replacing flight geometry alone targets a measured subset, not the entire rendering cost.

## Plan and implementation

- [x] Extract actual illustrated strawberry/chocolate composite views offline from the two concept sheets approved in chat. Four approximate labeled views each, alpha-masked and palette-quantized into one 192 × 96 PNG, 48 × 48 cells. The concept images themselves are not camera-calibrated spritesheets. The generated body and topping strips are not registered, so use the already composited views rather than pretending they can be separated accurately.
- [x] Gate the experiment with explicit `?flightSprites=1`. Only Pixi flight rendering uses the asset, and only for the two illustrated flavors; preserve procedural fallback for other flavors, missing atlas and unsupported frame. No new game rule, timing, placement, slot, tray, save or default-rendering changes.
- [x] Load/decode one atlas only in the enabled Pixi initialization path; eight texture rectangles share one owned source. Use a reusable bounded sprite pool (at most board slot count × plate capacity); hide unused sprites, destroy source/frames/pool with board. No runtime rasterization, additional animation loop or per-frame sprite allocation after pool warm-up. Keep offline version consistency by including PNG in the existing Workbox precache. The installed worker downloads the small asset even when the flag is off; no default runtime decoding/upload.
- [x] Select nearest cyclic angle from the source labels; position using existing world interpolation, wedge midpoint, perspective scale and lift. Frame stepping and approximate artwork size/anchor are intentional experimental limitations. Mixed procedural and sprite flights use separate layers, so overlap order may differ. Stationary cakes retain their existing artwork; visual transition may be noticeable.
- [x] Include flag in performance report, count sprite and procedural flight samples, time sprite selection and hybrid preparation separately. Existing `pixi.flightGeometry` remains the baseline metric when flag is off.
- [x] Add tests for explicit opt-in, cyclic frame selection and unsupported flavors.
- [ ] Existing CI (strict lint, Vitest, build, generated service worker).
- [ ] Desktop and iPhone A/B visual and performance verification, offline reload, visibility, orientation, reduced-motion, queue, undo/restart. No claim of visual parity or energy reduction before measurement.

## Actual atlas

![Eight extracted composite frames](../../src/assets/cake/experimental-flight-atlas.png)

Top row strawberry, bottom chocolate; four columns approximately 0°, 90°, 180°, 270° (chocolate F0/F2/F4/F6). Extracted from the bottom composite rows, using manually traced masks refined with GrabCut, resized/centered per tile and quantized to 15 foreground colors plus transparency. File size 4,221 bytes, decoded RGBA8 estimate 72 KiB excluding GPU implementation overhead. The original artwork files are retained in the conversation, not copied into the repository. Source SHA-256:
- `cake_slice_asset_pipeline_infographic.png`: `4517c369a2d0c65ab92b753f82dbd641a74b04c587aaf910b8d86812828358d4`
- `chocolate_cake_rotation_pipeline.png`: `8039fa3244e4f50de0a45c33bdc7d0273e4f0ec8985fae47977bb4c3ada8cd53`
- Atlas SHA-256: `1ae0bbfb9a4b3cfb1e22754c97d76be8305ce587393c6f44e50e6fa2775d6555`

This is a checked-in illustrative prototype, not a reproducible build-time output from the game geometry. A production atlas should be generated deterministically from the authoritative geometry and material palette, with a common anchor, camera, angle sampling and alpha coverage. Consider a material-ID/mask atlas and separate topper sprites only once the geometry-aligned source exists. A single RGB tint cannot reproduce independent frosting, sponge, cream and shadow colors. Evaluate merged versus separated textures for draw overhead and memory.

## Acceptance and rollback

Compare normal URL with `?flightSprites=1` after deployment. Move strawberry/chocolate slices, then other flavors, including concurrent transfers. Verify no missing sprites at beat boundaries, no persistent flights, no reload, and saved progress unchanged. Compare comparable move sequences with the existing Performance tracking switch. Compare `pixi.flightHybridPreparation` against baseline `pixi.flightGeometry`, accounting for number of flight samples/frames and flavor mix. Flag alone does not establish atlas load success: check nonzero sprite samples. A missing atlas must leave the entire flight path procedural. Test offline with an activated worker. Remove query flag to restore existing rendering; no migration needed. Do not alter stationary cake rendering, camera or default profile in this experiment.
