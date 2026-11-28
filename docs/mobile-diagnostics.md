# Mobile rendering diagnostics

Reported symptom: a Redmi phone continuously flickers or displays black, even while idle and in incognito mode. The cause is not established. Separate hypotheses rather than changing multiple subsystems simultaneously.

## Test URLs (after this change is deployed)

- Control: https://paleite.github.io/cake-slice-puzzle/?graphics=enhanced
- Without GPU-intensive filters: https://paleite.github.io/cake-slice-puzzle/?graphics=compatible
- Without speculative worker computation: https://paleite.github.io/cake-slice-puzzle/?noSpeculation=1
- Without motion: https://paleite.github.io/cake-slice-puzzle/?noMotion=1

An optional combined fallback is https://paleite.github.io/cake-slice-puzzle/?graphics=compatible&noSpeculation=1&noMotion=1.

Open each separately in the same browser, preferably with the same starting board; observe the page at rest, then make a few moves if possible. Record phone model, browser/version, whether the entire device display or only the webpage goes black, and which URL behaves differently. Repeat a successful isolation test against the control. Do not clear saved game data or change multiple settings during a single comparison. A successful test narrows the cause; it does not prove a specific GPU driver defect.

## Contract

- URL parameters are read before the store starts speculative work or React renders the board. Overrides are page-local, not persistent settings; reopening the plain URL restores automatic behavior.
- Automatic graphics uses CSS filter syntax and the SVG blur interface as capability checks, not proof of reliable GPU execution. Explicit graphics overrides permit a controlled comparison. Compatibility omits live SVG filter definitions and references, uses a separate filter-free tray SVG, suppresses CSS filters and the combo burst, and retains the board geometry, gradients, gameplay, animations and worker behavior.
- `noSpeculation=1` prevents speculative scheduling and worker creation at startup. A real placement still uses the existing exact resolver and refill policy.
- `noMotion=1` takes the reduced-motion presentation path, disables CSS animation/transition and skips the decorative combo overlay. Actual events, score and high score are unchanged.
- The settings are independent and composable. No user-agent blocklist, GPU benchmark, storage reset, service-worker changes or layout changes.

## Verification

Unit tests cover parsing, default capability fallback, explicit overrides, and worker scheduling. The independent Chromium workflow runs all four links, automatic mode, simulated missing filter support, and a combined fallback against the same saved-game fixture; verifies filters, animation state, actual worker resolution and identical saved outcomes. It blocks service workers to isolate these variables. This cannot reproduce device-specific GPU faults; the affected handset is the acceptance test.

## Reusable debugging practice

For device-specific failures, provide independently switchable URL diagnostic modes before rendering; compare against an explicit control on the affected device, preserve game state, document the experiment, and only then change defaults or add persistent settings. Prefer capability detection plus an explicit escape hatch over device-brand sniffing.
