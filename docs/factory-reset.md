# Factory reset

Baseline: [32710c8](https://github.com/paleite/cake-slice-puzzle/tree/32710c8541a997cdc28f0eca05b09739e2a0801c). User requested an irreversible settings action, distinct from Restart game, that deletes all progress and high scores. Related roadmap: MEM-03 (persistence boundary), LIFE-02 (teardown), LIFE-03 (multi-tab conflict policy), WEB-03 (offline lifecycle).

![Factory reset state flow](factory-reset.svg)

## Ownership and scope

- `src/lib/persistence.ts`: current run and high score use `cake-slice-puzzle:`-prefixed localStorage keys. Delete **all keys in that namespace**, not merely the two current versioned keys. Snapshot keys before deleting, preserve similarly named but unrelated keys. Future game-owned persistent keys must share the namespace or explicitly join the reset contract.
- `src/lib/diagnostics.ts`: settings are URL overrides read once at startup, not stored preferences. Replace the URL with Vite's app base, removing query and hash; restart the JS session. Device/browser accessibility preferences remain external.
- `src/lib/game-performance.ts`: live recording and retained report are memory-only; a fresh document clears them, including its observers and listeners. Already exported clipboard reports are outside game storage.
- The store owns progress, score, high-score-before-placement, undo, bomb state, queue, selection, presentation and pending resolution. Cancel worker/fallback before replacing state; old replies are rejected by ownership guards. Do not call normal restart (which saves a new opening and preserves records). The fresh game is not persisted until a normal commit.
- Workbox precache and registration hold versioned application assets, not progress; retain them for offline use. Do not call localStorage.clear(), clear origin caches, unregister service workers or touch unrelated applications.

## UX and failure handling

Settings → Factory reset (destructive styling) → native confirmation explicitly names current progress, high scores and saved settings and says irreversible. Cancel does not invoke deletion, reset or navigation. Confirm performs synchronous scoped removal, cancels and replaces the active game state, then navigates to the default app base. No origin-wide data clear. On storage failure show a warning and remain in the current document. Storage deletion is not transactional: a failure can leave partial deletion. The prompt asks the user to close other game tabs first; no cross-tab locking or synchronization is introduced (LIFE-03 remains open). Other tabs or older builds can otherwise recreate data; this is a single-document reset, not a browser-wide wipe.

## Verification

Automated tests: confirmation cancel/confirm/failure, all namespace keys (including unknown and obsolete), unrelated-key preservation, idempotency, inaccessible storage, worker cancellation with queued placements and late reply, undo disabled, fresh game and zero high score after reimport. Existing restart and save behavior remains covered. CI and manual browser/offline tests pending at authoring time. No performance claim: reset is explicit, synchronous and O(number of localStorage keys); no polling, new dependency or regular-work change. Manual: cancel then compare score and board; confirm while active, after reload check default URL and zero scores, play again and confirm new save; repeat with legacy renderer and offline PWA; inspect storage for other project data. Close other tabs before reset.

## Rollout and rollback

Default available in settings, no flags, no schema migration, no service-worker configuration changes. Reverting the feature removes the action but cannot restore explicitly deleted data. Do not mark related roadmap items completed based on this feature. Device/browser verification and LIFE-03 remain pending.
