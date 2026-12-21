# To-do

- [ ] Investigate cross-tab state synchronization and persistence race conditions.

  Factory reset and concurrent gameplay can leave another tab with obsolete in-memory state, potentially resurrecting deleted progress or overwriting newer commits. Review the existing persistence, lifecycle, worker, placement queue and presentation contracts, including [factory reset](docs/factory-reset.md), [service worker lifecycle](docs/service-worker-session-lifecycle.md) and the [performance roadmap](docs/performance-roadmap.md).

  - Compare conditional visibility rehydration and native storage-event invalidation with BroadcastChannel and TanStack Query.
  - Evaluate localStorage as the authoritative committed snapshot, TanStack Query as the reactive synchronization layer, and Zustand as the owner of transient interaction/execution state. Compare against a minimal Zustand-only implementation.
  - Distinguish eventual synchronization from atomic revision validation; evaluate Web Locks, generation tokens, IndexedDB transactions and single-writer ownership. Account for lost updates, stale-state resurrection, partial failures and older active application versions.
  - Preserve offline operation, existing gameplay and presentation contracts, namespace isolation and factory-reset semantics. Avoid polling, unconditional reloads and independently writable replicas.
  - Establish the required consistency guarantees and obtain approval of the architectural direction before changing production behaviour.
  - Verify sequential tab switching, suspended tabs, concurrent commits/reset, obsolete worker results, queued moves, high scores, storage failures, migration and supported mobile browsers. Measure dependency and runtime impact.

  Research references: [localStorage query source](https://github.com/TanStack/query/discussions/1303), [separate uncommitted edits](https://github.com/TanStack/query/discussions/1626), [Thinking in React Query](https://tkdodo.eu/thinking-in-react-query), [network mode](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode), [Zustand persistence](https://zustand.docs.pmnd.rs/integrations/persisting-store-data).

  Status: investigation pending; no library or consistency policy selected.
