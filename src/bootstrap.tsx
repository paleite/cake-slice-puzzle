import React from "react";
import ReactDOM from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { diagnostics } from "./lib/diagnostics";
import "./styles.css";

// Set the CSS flags before the first React render.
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
function syncAppHeight() {
  const height = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty("--app-height", `${Math.round(height)}px`);
}
if (!diagnostics.noViewportSync) {
  syncAppHeight();
  window.visualViewport?.addEventListener("resize", syncAppHeight);
  window.visualViewport?.addEventListener("scroll", syncAppHeight);
  window.addEventListener("orientationchange", syncAppHeight);
  window.addEventListener("resize", syncAppHeight);
}

if (!diagnostics.noServiceWorker) {
let hadController = navigator.serviceWorker?.controller != null;
navigator.serviceWorker?.addEventListener("controllerchange", () => {
  if (!hadController) {
    hadController = true;
    return;
  }
  window.location.reload();
});

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    void registration?.update();
  },
});
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
