import { describe, expect, it, vi } from "vitest";

import { registerGameOffline, startOfflineRegistration } from "./offline-registration";

function fixture(loaded = true, debug = true) {
  const worker = Object.assign(new EventTarget(), { state: "installing", scriptURL: "https://example.test/cake-slice-puzzle/sw.js", postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), {
    scope: "https://example.test/cake-slice-puzzle/",
    installing: worker,
    waiting: null as typeof worker | null,
    active: null as typeof worker | null,
    update: vi.fn(),
    unregister: vi.fn(),
  });
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: null as typeof worker | null,
    register: vi.fn<(script: string, options: RegistrationOptions) => Promise<typeof registration>>().mockResolvedValue(registration),
  });
  const page = new EventTarget();
  const log = vi.fn<(event: string, detail: unknown) => void>();
  const start = () => startOfflineRegistration({
    serviceWorker: serviceWorker as unknown as ServiceWorkerContainer,
    page,
    isLoaded: () => loaded,
    base: "/cake-slice-puzzle/",
    debug,
    log,
  });
  return { worker, registration, serviceWorker, page, log, start };
}

describe("offline session lifecycle", () => {
  it("registers exactly once after load with the existing app scope", async () => {
    const f = fixture(false);
    const dispose = f.start();
    expect(f.serviceWorker.register).not.toHaveBeenCalled();
    f.page.dispatchEvent(new Event("load"));
    f.page.dispatchEvent(new Event("load"));
    await Promise.resolve();
    expect(f.serviceWorker.register).toHaveBeenCalledExactlyOnceWith("/cake-slice-puzzle/sw.js", {
      scope: "/cake-slice-puzzle/", updateViaCache: "none",
    });
    expect(f.log).toHaveBeenCalledWith("registered", expect.objectContaining({ installing: "installing" }));
    dispose();
  });

  it("observes installation, waiting and controller change without update or takeover commands", async () => {
    const f = fixture();
    const dispose = f.start();
    await Promise.resolve();
    f.registration.dispatchEvent(new Event("updatefound"));
    f.registration.dispatchEvent(new Event("updatefound"));
    f.worker.state = "installed";
    f.registration.waiting = f.worker;
    f.worker.dispatchEvent(new Event("statechange"));
    f.serviceWorker.controller = f.worker;
    f.serviceWorker.dispatchEvent(new Event("controllerchange"));
    f.serviceWorker.dispatchEvent(new Event("controllerchange"));
    expect(f.log).toHaveBeenCalledWith("statechange", expect.objectContaining({ waiting: "installed" }));
    expect(f.log.mock.calls.filter(([event]) => event === "worker-state")).toHaveLength(1);
    expect(f.log.mock.calls.filter(([event]) => event === "controllerchange (no reload)")).toHaveLength(2);
    expect(f.registration.update).not.toHaveBeenCalled();
    expect(f.registration.unregister).not.toHaveBeenCalled();
    expect(f.worker.postMessage).not.toHaveBeenCalled();
    dispose();
    const count = f.log.mock.calls.length;
    f.worker.dispatchEvent(new Event("statechange"));
    f.serviceWorker.dispatchEvent(new Event("controllerchange"));
    f.page.dispatchEvent(new Event("pagehide"));
    expect(f.log).toHaveBeenCalledTimes(count);
  });

  it("does not observe or log lifecycle events in normal mode", async () => {
    const f = fixture(true, false);
    const dispose = f.start();
    await Promise.resolve();
    f.worker.dispatchEvent(new Event("statechange"));
    f.serviceWorker.dispatchEvent(new Event("controllerchange"));
    expect(f.serviceWorker.register).toHaveBeenCalledTimes(1);
    expect(f.log).not.toHaveBeenCalled();
    dispose();
  });

  it("cancels registration if disposed before load", () => {
    const f = fixture(false);
    f.start()();
    f.page.dispatchEvent(new Event("load"));
    expect(f.serviceWorker.register).not.toHaveBeenCalled();
  });

  it("handles denied or failed registration without interrupting gameplay", async () => {
    const f = fixture();
    f.serviceWorker.register.mockRejectedValueOnce(new Error("offline"));
    const dispose = f.start();
    await vi.waitFor(() => expect(f.log).toHaveBeenCalledWith("registration-failed", "Error: offline"));
    dispose();
  });
});

describe("registration entry point", () => {
  it("does not register when disabled, even with a supported browser", () => {
    const register = vi.fn();
    vi.stubEnv("PROD", true);
    vi.stubGlobal("navigator", { serviceWorker: { register } });
    try {
      registerGameOffline(false, true)();
      expect(register).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

  it("does not throw in an unsupported environment", () => {
    vi.stubEnv("PROD", true);
    vi.stubGlobal("navigator", {});
    try { expect(() => registerGameOffline(true, true)()).not.toThrow(); }
    finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });
});
