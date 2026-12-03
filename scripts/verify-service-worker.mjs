// Evaluate only Workbox's generated registration declarations with stubs.
// This is a build-policy check, not a browser or service-worker simulation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../dist/sw.js", import.meta.url), "utf8");
let immediateActivation = 0;
let immediateClaim = 0;
let manifest = null;
const routes = [];
const listeners = new Map();
const workbox = {
  precacheAndRoute(entries) { manifest = entries; },
  cleanupOutdatedCaches() {},
  clientsClaim() { immediateClaim++; },
  createHandlerBoundToURL(url) { return { shell: url }; },
  NavigationRoute: class {
    constructor(handler, options) { this.handler = handler; this.options = options; }
  },
  registerRoute(...args) { routes.push(args); },
};
function define(_dependencies, factory) { factory(workbox); }
const self = {
  define,
  addEventListener(type, listener) { listeners.set(type, listener); },
  skipWaiting() { immediateActivation++; },
  clients: { claim() { immediateClaim++; } },
};
runInNewContext(source, { self, define, console }, { timeout: 1000 });
assert.equal(immediateActivation, 0, "Never skip waiting during worker initialization");
assert.equal(immediateClaim, 0, "Never force claim during worker initialization");
assert.ok(Array.isArray(manifest) && manifest.some(entry => (typeof entry === "string" ? entry : entry.url) === "index.html"), "Precache index.html");
assert.equal(routes.length, 1, "Only the precached app-shell navigation route");
const [navigationRoute] = routes[0];
assert.equal(navigationRoute.handler.shell, "index.html");
const allowlist = navigationRoute.options.allowlist;
for (const path of ["/cake-slice-puzzle/", "/cake-slice-puzzle/?debug=1", "/cake-slice-puzzle/index.html?diagnostics=1"]) {
  assert.ok(allowlist.some(pattern => pattern.test(path)), "App shell must cover " + path);
}
assert.ok(!allowlist.some(pattern => pattern.test("/water-sort-puzzle/")), "Do not cover other apps");
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
assert.ok(!html.includes("registerSW.js"), "Do not inject another registrar");
console.log("Generated service worker: deferred activation, scoped precache shell and native registration verified.");
