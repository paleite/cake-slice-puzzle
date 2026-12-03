> **Archived:** the numbered navigation UI is retired; direct historical preset URLs still parse for engineering use. See [the Android plan](android-rendering-and-queue.md).

# Rendering diagnostic cycler

Open `?diagnostic=0` or Settings → Rendering diagnostics. The plain native navigation bar shows the mode number/name and Previous, Next and Exit links. Each link performs a full document navigation, rather than replacing live renderer resources. Use the same saved game; no storage is cleared, settings are not persisted, and ordinary URLs keep their previous behavior. The control sits outside the React root and is created before importing game code. If even that control is black, navigate directly via the address bar (for example `?diagnostic=2` for no background). A browser/GPU-wide failure can obscure the control too.

| Display number | URL index | Experiment |
| --- | --- | --- |
| 1 | 0 | Plain HTML: no game modules or CSS imported |
| 2 | 1 | Original game |
| 3 | 2 | Both fullscreen SVG backgrounds removed |
| 4 | 3 | CSS-only viewport height |
| 5 | 4 | No tray (observe only) |
| 6 | 5 | No HUD |
| 7 | 6 | No board (observe only) |
| 8 | 7 | No SW registration/update/reload listener |
| 9 | 8 | Pixi board |
| 10 | 9 | Pixi DPR 1 |
| 11 | 10 | Combined lightweight Pixi, playable; live SVG tray remains |
| 12 | 11 | React/store shell, no artwork, motion or speculative worker |

Modes are independent unless described as combined. Existing URL flags remain supported; explicit flags override preset values. No-tray/HUD placeholders reserve approximate space rather than measuring or mounting the original components; changes in geometry are a possible confound. No-viewport mode leaves the normal grid in place and uses CSS 100dvh (not a wholesale layout rewrite).

Mode 8 **does not bypass an already controlling service worker**; it skips registration and our automatic reload listener. To isolate an existing controller, use a fresh browser context or Chrome DevTools bypass-for-network; do not clear storage indiscriminately, as saved games and high scores are local. Plain HTML still executes the small bootstrap/diagnostic script and can be served by an existing controller. No React, Zustand, Pixi, game CSS or resolution worker is imported there.

Ask the tester to report the displayed mode number and whether it is stable, flickers, black, or partially visible. Wait for several seconds at rest, and make a move in playable modes if safe. Compare normal and private browsing; do not infer causality from one successful load. If no-background succeeds repeatedly, separately isolate countertop and fixed overlay in a follow-up. If only the combined mode succeeds, re-enable one feature at a time.

Leading hypothesis: browser paint/compositing or GPU driver fault triggered by shared rendering surfaces, especially the fullscreen SVG background/transparent fixed overlay. Evidence: no-board still fails, SVG and WebGL both fail, filter removal changes artifacts, and partial rendering/pixel corruption. Service-worker/version issues and viewport churn are separate plausible contributors. Not confirmed on the affected device.
