import React from "react";
import ReactDOM from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { debugCount } from "./lib/performance-debug";
import { isPageSuspended } from "./lib/page-lifecycle";
import { useGameStore } from "./store/game-store";
import { App } from "./App";
import { diagnostics } from "./lib/diagnostics";
import "./styles.css";

// Set the CSS flags before the first React render.
document.documentElement.dataset.renderProfile = diagnostics.profile;
document.documentElement.dataset.graphics = diagnostics.graphics;
document.documentElement.dataset.motion = diagnostics.noMotion ? "off" : "system";
document.documentElement.dataset.gradients = diagnostics.noGradients ? "off" : "on";
document.documentElement.dataset.background = diagnostics.noBackground ? "off" : "on";
document.documentElement.dataset.countertop = diagnostics.noBackground || diagnostics.noCountertop ? "off" : "on";
document.documentElement.dataset.overlay = diagnostics.noBackground || diagnostics.noOverlay ? "off" : "on";
document.documentElement.dataset.shadows = diagnostics.noShadows ? "off" : "on";
document.documentElement.dataset.viewport = diagnostics.noViewportSync ? "css" : "sync";

// prompt mode keeps updates from reloading the running game; Workbox skipWaiting
// activates the new service worker so a normal page refresh picks up the new build.
let lastAppHeight: number | undefined;
function syncAppHeight() {
  debugCount("viewport.events");
  if (isPageSuspended()) return;
  const height = Math.round(window.visualViewport?.height ?? window.innerHeight);
  if (height === lastAppHeight) return;
  lastAppHeight = height;
  document.documentElement.style.setProperty("--app-height", `${height}px`);
  debugCount("viewport.writes");
}
if (!diagnostics.noViewportSync) {
  syncAppHeight();
  window.visualViewport?.addEventListener("resize", syncAppHeight);
  window.visualViewport?.addEventListener("scroll", syncAppHeight);
  window.addEventListener("orientationchange", syncAppHeight);
  window.addEventListener("resize", syncAppHeight);
  document.addEventListener("visibilitychange", syncAppHeight);
  window.addEventListener("pageshow", syncAppHeight);
  import.meta.hot?.dispose(() => {
    window.visualViewport?.removeEventListener("resize", syncAppHeight);
    window.visualViewport?.removeEventListener("scroll", syncAppHeight);
    window.removeEventListener("orientationchange", syncAppHeight);
    window.removeEventListener("resize", syncAppHeight);
    document.removeEventListener("visibilitychange", syncAppHeight);
    window.removeEventListener("pageshow", syncAppHeight);
  });
}

if (!diagnostics.noServiceWorker) {
let hadController = navigator.serviceWorker?.controller != null;
navigator.serviceWorker?.addEventListener("controllerchange", () => {
  if (!hadController) {
    hadController = true;
    return;
  }
  debugCount("serviceWorker.reloads");
  window.location.reload();
});

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    debugCount("serviceWorker.updateAttempts");
    void registration?.update();
  },
});
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (diagnostics.debug) {
  void import("./lib/performance-panel").then(({ mountPerformancePanel }) => {
    const dispose = mountPerformancePanel(() => {
      const state = useGameStore.getState();
      return { idle: state.presentation === null && state.pendingPlacement === null && !isPageSuspended() && !diagnostics.speculationEnabled, board: state.game };
    });
    import.meta.hot?.dispose(dispose);
  });
}
