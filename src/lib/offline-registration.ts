/**
 * Native registration, following the browser-managed waiting lifecycle:
 * https://developer.chrome.com/docs/workbox/service-worker-lifecycle
 * Registration and observation deliberately have no authority to navigate,
 * force activation or mutate game state.
 */
type OfflineEnvironment = Readonly<{
  serviceWorker: ServiceWorkerContainer;
  page: EventTarget;
  isLoaded: () => boolean;
  base: string;
  debug: boolean;
  log: (event: string, detail: unknown) => void;
}>;

export function startOfflineRegistration(environment: OfflineEnvironment): () => void {
  const { serviceWorker, page, isLoaded, base, debug, log } = environment;
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let started = false;

  function observe(event: string, detail: unknown): void {
    if (debug) { log(event, detail); }
  }

  function observeRegistration(registration: ServiceWorkerRegistration): void {
    if (!debug || lifetime.signal.aborted) { return; }
    const observed = new WeakSet<ServiceWorker>();
    function snapshot(event: string): void {
      observe(event, {
        scope: registration.scope,
        installing: registration.installing?.state ?? null,
        waiting: registration.waiting?.state ?? null,
        active: registration.active?.state ?? null,
        controller: serviceWorker.controller?.state ?? null,
      });
    }
    function watch(worker: ServiceWorker | null): void {
      if (worker === null || observed.has(worker)) { return; }
      observed.add(worker);
      worker.addEventListener("statechange", () => {
        snapshot("statechange");
        observe("worker-state", { scriptURL: worker.scriptURL, state: worker.state });
      }, options);
    }
    function updateFound(): void {
      watch(registration.installing);
      snapshot("updatefound");
    }
    registration.addEventListener("updatefound", updateFound, options);
    watch(registration.installing);
    watch(registration.waiting);
    watch(registration.active);
    snapshot("registered");
  }

  function register(): void {
    if (started || lifetime.signal.aborted) { return; }
    started = true;
    observe("register", { script: base + "sw.js", scope: base });
    void serviceWorker.register(base + "sw.js", { scope: base, updateViaCache: "none" })
      .then(observeRegistration)
      .catch((error: unknown) => {
        if (!lifetime.signal.aborted) { observe("registration-failed", String(error)); }
      });
  }

  if (debug) {
    serviceWorker.addEventListener("controllerchange", () => {
      observe("controllerchange (no reload)", {
        scriptURL: serviceWorker.controller?.scriptURL ?? null,
        state: serviceWorker.controller?.state ?? null,
      });
    }, options);
    page.addEventListener("pagehide", () => observe("pagehide", null), options);
  }
  if (isLoaded()) { register(); }
  else { page.addEventListener("load", register, { once: true, signal: lifetime.signal }); }
  return () => lifetime.abort();
}

export function registerGameOffline(enabled: boolean, debug: boolean): () => void {
  if (!enabled || !import.meta.env.PROD || typeof navigator === "undefined" || !("serviceWorker" in navigator)) { return () => {}; }
  return startOfflineRegistration({
    serviceWorker: navigator.serviceWorker,
    page: window,
    isLoaded: () => document.readyState === "complete",
    base: import.meta.env.BASE_URL,
    debug,
    log: (event, detail) => console.log("[cake:sw]", event, detail),
  });
}
