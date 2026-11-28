# Experimental PixiJS board renderer

The Redmi symptoms so far implicate board graphics, but do not establish a specific GPU fault. Water Sort Puzzle uses PixiJS 8.20.1 with WebGL; this experiment uses the same exact version.

After merge and deployment:

- Control: https://paleite.github.io/cake-slice-puzzle/?renderer=svg
- Split SVG: https://paleite.github.io/cake-slice-puzzle/?renderer=split
- PixiJS (link 11): https://paleite.github.io/cake-slice-puzzle/?renderer=pixi
- Optional combined fallback: https://paleite.github.io/cake-slice-puzzle/?renderer=pixi&graphics=compatible&noMotion=1&noSpeculation=1

Only the board rendering changes. The Pixi renderer submits the existing projected M/L/Z polygon vertices directly as Graphics commands to WebGL. No SVG artwork, SVG-to-texture conversion or Canvas 2D renderer is used on the board. The original HTML hitboxes, perspective camera, board state, transfer geometry, presentation phases and storage remain shared. The HUD and tray intentionally retain their previous DOM/SVG renderer to isolate the board.

The experimental art uses solid colors, shared original topping silhouettes and completion faces, and omits decorative board/cake blur, patterns and gradients. The original 660 ms clear squash/spin/fade and score popup are restored; the popup uses HTML text rather than SVG. It retains geometric rotation, sector reflow and flying slices, unless reduced motion is requested. It is deliberately not pixel-identical: a successful Pixi experiment isolates the alternative rendering path plus simplification, not a single proven GPU defect.

Pixi is lazy-loaded only for its URL, uses an on-demand render loop during active presentation, and redraws on state/size changes. Device pixel ratio is capped at 2. Initialization errors and context loss are visible and do not silently fall back to SVG. Normal URLs and saved games are unchanged. No device sniffing.

Chromium CI uses software WebGL and checks actual draw calls, no board SVG, mobile resizing, placement, equivalent saved state and high score, plus the reduced-motion/compatibility combination. Physical Redmi acceptance remains required.
