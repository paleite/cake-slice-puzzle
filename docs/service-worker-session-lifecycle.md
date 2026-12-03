# Service worker: version-consistent sessions without forced reloads

## Evidence

Baseline [b2fa129](https://github.com/paleite/cake-slice-puzzle/tree/b2fa12988c3e1dbd18084243dc1c080868b16337). Maintainer reports reloads after matching-plate animations and when navigating to rendering options; no reload when opening settings or placing non-matching plates. The same renderer with `?noServiceWorker=1&debug=1` worked. This disables registration and application controllerchange handling, not an already controlling worker. It strongly implicates the update lifecycle; it does not prove which event caused each reload or establish that Android blackouts share this cause.

Source-confirmed: bootstrap registers immediately, explicitly calls update(), and calls location.reload() for controller changes after first activation. Workbox prompt mode is combined with skipWaiting:true and clientsClaim:true. That contradicts the intended deferred-update policy. Vite's virtual registration helper may itself reload on update takeover, so remove both reload owners.

## Prior art

- [Workbox service worker lifecycle](https://developer.chrome.com/docs/workbox/service-worker-lifecycle): default waiting behavior protects existing clients and lazy-loaded hashed assets.
- [Workbox app shell](https://developer.chrome.com/docs/workbox/app-shell-model): generated navigateFallback serves the precached HTML of the active release.
- [MDN native register](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register) and [updateViaCache](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/updateViaCache): standard registration API and update fetch policy.
- [Vite PWA registration helper source](https://github.com/vite-pwa/vite-plugin-pwa/blob/main/src/client/build/register.ts): built-in reload behavior on controlling/activated events; we do not need the update prompt.
- Water Sort [registration](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/src/components/app/offline-registration.tsx) and [worker](https://github.com/paleite/water-sort-puzzle/blob/f91126cb17601f01ad332fca7653739c6272dc19/scripts/offline/service-worker.js): register on load, updateViaCache:none, no skipWaiting, versioned cached shell. Use these patterns with existing generated Workbox rather than copying the custom cache implementation.

![Before and after service worker lifecycle](service-worker-lifecycle.svg)

## Plan (WEB-03)

- [x] Native registration once per document, after load or immediately if load complete.
  - [x] Production only; feature detect serviceWorker; honor noServiceWorker.
  - [x] Keep existing sw.js URL and app scope; updateViaCache:none. No explicit update(), skip-waiting messages, auto-reload or polling.
  - [x] Disable Vite PWA auto-injected registration; no virtual registration helper.
- [x] Generated worker configuration.
  - [x] skipWaiting:false and clientsClaim:false; let the browser activate at its normal client boundary. First install may not control the initial document.
  - [x] Precache current release and use app-shell navigation fallback scoped to root/index.html (including query flags); retire network-first HTML route so a new HTML shell cannot pair with old precached assets on these routes.
  - [x] Keep Workbox cleanup and existing registration identity; no broad cache deletion, unregister, or saved-game migration. Old cake-pages runtime cache is no longer read; leave it untouched.
- [x] Opt-in console diagnostics.
  - [x] Log navigation type, registration start/success/failure, installing/waiting/active states, controller changes and pagehide. Log no per-frame events; no debug polling.
  - [x] Event observers have explicit disposal and cannot initiate navigation or activation. Keep production registration failures nonfatal.
- [ ] Verification.
  - [ ] Vitest doubles for deferred/complete load, unsupported/disabled, repeated updatefound/controllerchange, pending worker observation, rejected registration and cleanup. Assert registration arguments and no update or takeover messages.
  - [ ] Build and lint; generated worker policy check (no unconditional skipWaiting or clients.claim, app shell route, no network-first navigation).
  - [ ] Manual desktop A/B deployment and offline session checks below; no Playwright.

## Manual acceptance

1. After deployment, close all Cake Slice tabs and standalone windows, then reopen. If a legacy worker still serves the old release, use DevTools Application > Service Workers to inspect the installed/waiting/active worker; avoid Skip waiting during gameplay. If necessary for one-time desktop testing, unregister only the Cake Slice registration and reload; do not clear site data (other apps share this origin).
2. Open normal game and then ?debug=1. Enable Preserve log in Chrome Console, filter [cake:sw]. Verify new document navigation type and registered scope; no reload after matching animation, non-matching placement, settings open. Rendering options intentionally navigates to ?diagnostics=1; it should show the options page, not bounce back to game.
3. With build A open, deploy B. Observe installation and waiting (DevTools Update is acceptable as a controlled test; leave Update on reload disabled). Continue playing on A, including first worker creation and lazy Pixi load. Open second tab, confirm old release remains coherent. No forced reload. Close all controlled clients; reopen B and confirm committed game/highscore.
4. After worker controls a page and precaching succeeds, switch Network Offline and reload normal and options URLs. Play a match, reload, verify progress. Reconnect. Repeat on actual Android before claiming device compatibility.

Trade-off: a waiting update can remain pending indefinitely while a client stays open. No automatic apply button in this fix; deliberately prefer session stability. First-install offline availability begins after installation and a controlled navigation. DevTools force-update can bypass normal waiting. Old already-loaded scripts cannot be patched in place; migration may require closing old clients. Workbox does not provide byte-integrity verification of every deployment asset; do not claim atomic CDN rollout. No changes to renderer, queue, scoring, or storage.

The implementation includes seven Vitest cases and a generated-worker declaration check in the existing CI workflow. Actual browser lifecycle and offline acceptance remain manual; the generated-policy check is not a browser simulation.
