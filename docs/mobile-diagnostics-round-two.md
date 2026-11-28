# Mobile rendering diagnosis: round two

## Observations from the affected Redmi

- Link 2 (compatible): horizontal corrupted regions in the board; HUD and tray still visible.
- Link 3 (no speculation): black flickering.
- Link 4 (no motion): immediately black, then flickering.
- Link 5 (all three restrictions): same as link 2.

These observations suggest filters affect the symptom, but do not establish a GPU-driver bug or exclude combinations. Speculation and motion are unlikely to be the sole cause.

## Next independent experiments

After merging and deployment:

6. https://paleite.github.io/cake-slice-puzzle/?noPatterns=1 — omit SVG cake crumb patterns and their overlay paths. Keep the CSS decorative background tile.
7. https://paleite.github.io/cake-slice-puzzle/?noGradients=1 — replace SVG gradients with solid paint, including the tabletop, plate art, toppings, tray surface and countertop SVG. CSS gradients remain unchanged to isolate SVG.
8. https://paleite.github.io/cake-slice-puzzle/?renderer=split — keep the tabletop SVG, but use independent bounded SVG roots for each plate, flying slice and reward.
9. https://paleite.github.io/cake-slice-puzzle/?renderer=split&graphics=compatible — split plus the existing filter-free mode.
10. https://paleite.github.io/cake-slice-puzzle/?noBoard=1 — omit all board SVG and placement controls, retain board space, HUD, tray and speculative scheduling. The board is intentionally not playable in this experiment.

The split renderer uses the same world projection, plate/cake components, draw order and existing HTML hit targets. Root positions and dimensions derive from the existing board viewBox. No changes to camera, resolver, saved games or the separate layout PR.

All flags are page-local and independently composable. Repeat the same test conditions on the affected phone; use link 8 and 10 first. Link 10 is an idle-display control, not a gameplay variant. If it still flickers, suspect a cause outside board artwork or a broader device/compositor issue.

## Verification

The existing Chromium diagnostics workflow checks the new variants, projected well coordinates, bounded independent roots, animation flight roots, omission of patterns/gradients including the relevant external assets, no board artwork/input for link 10, and identical saved outcomes for playable modes. Desktop/headless success cannot reproduce the affected GPU.
