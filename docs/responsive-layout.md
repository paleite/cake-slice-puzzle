# Responsive game layout

Status: PR #18 rebuilt against main at [bfe9835](https://github.com/paleite/cake-slice-puzzle/tree/bfe9835996e8c3d6a6af599e5f1333a8bb83765d), after the Android rendering migration, deferred placement queue, native service-worker lifecycle and CI consolidation. Original design: [f48a648](https://github.com/paleite/cake-slice-puzzle/tree/f48a648740101ff7fad062aa67cafaa884ddf226). Real viewport acceptance is outstanding.

![Responsive composition before and after](responsive-layout.svg)

## Problem and target

The current shell limits the entire game to 520px and independently fits the board into the remaining middle row. The HUD, board and tray therefore do not share a width on many viewports, and short landscape wastes height. Keep the original PR's design: one centered composition, a height- and width-constrained board up to 850 CSS pixels, aligned HUD/tray, and a right sidebar in short landscape.

## Implementation plan

- [x] LAYOUT-01: Establish one CSS sizing owner.
  - [x] Use the existing safe-area-adjusted shell as a named size-query container; retain fixed 100dvh and CSS-only viewport handling for the stable profile, and the legacy viewport fallback for the previous profile.
  - [x] Add an inner grid with named HUD, board and tray areas. Derive the aspect ratio from BOARD_VIEWBOX (516 × 510), not a duplicated numeric literal.
  - [x] Keep the game-over dialog outside that grid; place feedback overlays within the existing board frame.
- [x] LAYOUT-02: Fit the complete stacked composition.
  - [x] Constrain width to available shell width, 850px, and the height budget for HUD, two gaps, board and tray.
  - [x] Scale tray plates with shared width (72% row, three square wells); bound typography and HUD buttons (44–60px).
  - [x] Keep settings and game-over content scrollable when necessary in short windows.
- [x] LAYOUT-03: Short landscape.
  - [x] Switch at shell content-box aspect ratio >= 1.4 and height <= 600px, without changing React trees, game state, canvas ownership or presentation timeline.
  - [x] Board left, HUD/tray right; use available height for the board and reserve a bounded sidebar width.
  - [x] Change manifest orientation from portrait to any; preserve worker generation/registration policy.
- [x] LAYOUT-04: Preserve existing behavior.
  - [x] Same camera and projection, SVG viewBox, one Pixi canvas and percentage hit targets; existing ResizeObserver handles dimension changes. No extra observer or JavaScript viewport sync in stable mode.
  - [x] Retain queue reservations, rejection messages, activation waves, score feedback, settings, debug link and existing renderer profiles.
  - [x] No changes to game rules, persistence, random generator, resolver, worker client, service-worker code or CI configuration.
- [ ] LAYOUT-05: Acceptance.
  - [ ] Existing strict lint, Vitest, production build and generated worker policy pass on this revision.
  - [ ] Manual browser sizes and interaction checks below; real iOS/Android safe-area and PWA rotation checks.

## Sizing contract

Let W and H be shell content width and height, A = board viewBox width / height, G = gap, U = HUD height, C = 36px tray chrome, P = .24. In portrait/stacked mode the shared board width B is:

    B = min(W, 850px, max(0px, (H - U - C - 2G) / (1/A + P)))

Board height is B/A. Tray row width is 3PB; since it contains three equal square wells with gaps, its height is at most PB. Therefore the grid's normal stacked content fits the height budget. The formula assumes ordinary supported viewport sizes and the bounded HUD content; very short windows, increased browser text size and unusual scores need manual verification. The game is vertically centered if width limits the board.

Short landscape reserves sidebar width S = clamp(164px, .30W, 320px) and fits B = min(850px, H*A, W-S-G). The right column contains the same HUD and tray DOM, not duplicated controls or a second renderer. The original board coordinate system stays intact; scaling changes only display size. Pixi uses its existing resize owner, with rounding to canvas pixel dimensions.

Trade-offs: the 850px maximum and sidebar proportions are design starting points; the smaller a viewport, the smaller tray/hit targets become. The board remains square-ish by design rather than stretching to fill widescreen. The legacy profile keeps its original artwork and viewport fallback, but uses the same responsive grid, so it remains a renderer comparison, not a legacy-layout snapshot. No new animation clock, canvas, GPU effects, viewport listener or dependency.

## Manual verification (no Playwright)

Build and use the existing preview server:

```sh
npm ci
npm run lint
npm test
npm run build
node scripts/verify-service-worker.mjs
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open the game in Chrome DevTools responsive mode, keeping the same saved game. Test both default Pixi and ?profile=legacy. Use ?debug=1 for optional renderer counters. Use the actual installed PWA on iOS/Android to verify rotation and safe-area behavior. Do not clear saved games to refresh the service worker.

| Viewport (CSS px) | Expected layout |
| --- | --- |
| 1920 × 1080 | Stacked |
| 1783 × 864 | Stacked |
| 1440 × 900 | Stacked |
| 1280 × 720 | Stacked |
| 768 × 1024 | Stacked |
| 390 × 844 | Stacked |
| 320 × 568 | Stacked |
| 360 × 480 | Stacked |
| 844 × 390 | Sidebar |
| 568 × 320 | Sidebar |

- [ ] Stacked: HUD, board, tray share edges; sidebar: HUD and tray share right-column edges; board retains 516/510 aspect ratio.
- [ ] Board, tray and HUD remain within safe-area shell at each target size. Buttons >= 44px, text/large scores readable; settings and game-over controls reachable.
- [ ] Tap projected cell centers and edges; artwork, hit polygons, activation rings, score pops and numbered queue markers remain aligned in both renderers.
- [ ] While a matching transfer animates, queue remaining plates (including an occupied destination that will clear). Resize/rotate mid-animation and verify correct FIFO outcome, no canvas remount/reload, correct rejection feedback, and undo after the queue drains.
- [ ] Use debug snapshots before/after resizing and after settling: no repeated canvas rebuild/resize/RAF once idle. In stable mode there should be no viewport writes. Check actual console/page errors, not just counters.
- [ ] Open settings, Rendering options and return, verify debug flag and save retention. Repeat offline once the service worker controls the page; check orientation on installed PWA.

The original PR's Playwright workflow, browser script and screenshot artifacts are intentionally not restored. CI remains the single current workflow. Existing unit tests establish camera/domain contracts; they do not prove browser geometry or device compatibility. No real-device or desktop visual result is claimed until observed.
