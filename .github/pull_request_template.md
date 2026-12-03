## Problem and evidence

Roadmap IDs (or reason not applicable):

Describe the symptom, current behavior, baseline revision, affected source paths, reproduction and measured evidence. Explain why the current design exists. Distinguish source-confirmed facts, measurements and hypotheses.

## Cause

Explain the responsible mechanism, lifecycle, work amplification, allocation or dependency. Show a before diagram or visual evidence where useful; use a commit-pinned repository SVG/image and descriptive alt text. Explain why it is relevant.

## Solution

Describe the changed flow and ownership, invariants, failure handling and preserved gameplay/visual contracts. Show the after diagram or before/after screenshots where useful. Link the roadmap and source diagrams. State out-of-scope work.

## Alternatives and trade-offs

| Alternative | Benefit | Cost / risk | Decision |
| --- | --- | --- | --- |
| Current approach | | | |
| Proposed approach | | | |

Distinguish expected benefits from measured improvements; explain why the selected trade-off is acceptable.

## Implementation checklist

- [ ] Scoped roadmap items
  - [ ] Specific code or documentation changes
  - [ ] Invariants and resource ownership
  - [ ] Debug-only diagnostics where relevant
- [ ] Documentation and decision history
  - [ ] Update status and evidence for each affected roadmap ID
  - [ ] Preserve failed/reverted experiments and link evidence

## Verification checklist

- [ ] Automated checks
  - [ ] Strict ESLint (zero warnings), unit tests and production build
  - [ ] Lifecycle and exact-outcome unit/contract regressions as applicable
  - [ ] Performance invariants and debug-on/off behavior as applicable
- [ ] Comparison
  - [ ] Matched before/after workload, configuration, build SHA and sample size
  - [ ] Relevant metrics, distributions and observed regressions
- [ ] Manual/device verification
  - [ ] Relevant screenshots/animations, affected-browser and offline checks (manual; no Playwright CI)
  - [ ] State pending or unsupported checks explicitly

| Metric / scenario | Before | After | Evidence / environment |
| --- | --- | --- | --- |
| | | | |

Commands and CI links:

## Rollout and rollback

- [ ] Flags, defaults and reproducible diagnostic links documented
  - [ ] Storage and offline/cache compatibility checked
  - [ ] Revert plan and retained decision record

Explain remaining risks and blockers. Mark inapplicable items N/A with rationale, rather than checking them as passed. For documentation-only PRs, explain documentation verification and mark runtime-only items N/A. Follow [the mandatory PR protocol](../docs/performance-roadmap.md#pull-request-protocol-mandatory).
