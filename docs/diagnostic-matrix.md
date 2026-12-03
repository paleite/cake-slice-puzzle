> **Archived investigation:** the player-facing matrix and cycler are retired. Use the complete new rendering profile (default), previous profile (`?profile=legacy`), or optional `?debug=1`. Historical direct URL flags and automated regressions remain available. See [the Android plan](android-rendering-and-queue.md).

# Diagnostic matrix

Open `?diagnostics=1` (or Settings → Rendering diagnostics). This page uses only DOM controls, not the game bootstrap, React, game CSS or the resolver. The existing numbered cycler URLs are unchanged.

Open any direct test link, observe, then use the browser Back button even when the entire webpage is black. Record a result: Stable, Flickers, Black, Partial or Startup error. The report and custom selections are kept in sessionStorage, separate from game storage. Copy the report manually. No results are uploaded. Closing the tab can discard results. Use a fresh session for private browsing comparisons.

The matrix includes all original twelve presets plus individual countertop, fixed overlay, CSS shadow, filters, motion, speculation, gradient, pattern and split-SVG tests. Quiet SVG, quiet shell and one-component add-back modes allow narrowing interactions. The custom form composes explicit URL flags, with independent renderer and graphics-filter selectors, without additional deployments.

The launcher intentionally uses full document navigation. It cannot prevent a device-wide GPU failure. If the browser itself cannot recover, reopen the launcher. Existing controlling service workers may still serve navigation responses; noServiceWorker skips registration and the automatic reload listener, not the controller. noSpeculation skips speculative work, not all worker use. CSS shadows are separate from filter drop shadows and SVG shadows. noGradients and noPatterns affect game SVG artwork as before. No tray/HUD/board modes alter layout or remove interaction and are primarily observational controls.

Initial Redmi feedback: plain HTML is visible; advancing to Original flickers then black. Start with the no-background tests, CSS viewport, no service-worker updates and quiet shell. Compare the quiet shell with each add-back using the same saved game. Test combinations only after independent comparisons. A stable run is not proof of a fix; repeat on the affected device.

## Performance diagnostics

The default game now resolves actual placements only. Use `?speculation=1` to compare with the historical speculative scheduler; `noSpeculation=1` overrides that opt-in. The legacy comparison can be CPU-intensive. The custom launcher exposes both it and `debug=1` independently.

Open `?debug=1` (or use the standalone launcher) for a collapsible performance panel. Use Snapshot to refresh counters, or Start idle observation after the board has settled and Check idle observation after an interaction-free window (suggested 60 seconds). The report records counted owned work, not total browser CPU/GPU or energy. A repeated warning is aggregated by code. Select report exposes copyable JSON, and the launcher can show the last saved report from this tab. Debug mode does not poll while idle or upload reports. Visibility suspension discards unfinished worker computation and resumes the same pending move when visible; committed visual presentation is skipped on hide. See [performance batch](performance/evidence/2026-12-01-demand-driven.md) for limitations and comparison procedure.
