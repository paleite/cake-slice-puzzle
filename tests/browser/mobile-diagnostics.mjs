import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.env.GAME_URL ?? "http://127.0.0.1:4173/cake-slice-puzzle/";
const variants = [
  { query: "", graphics: "enhanced", motion: true, speculation: false },
  { query: "?graphics=enhanced&speculation=1", graphics: "enhanced", motion: true, speculation: true },
  { query: "?debug=1", graphics: "enhanced", motion: true, speculation: false, debug: true },
  { query: "?renderer=pixi&debug=1", graphics: "enhanced", motion: true, speculation: false, pixi: true, debug: true },
  { query: "?graphics=compatible", graphics: "compatible", motion: true, speculation: false },
  { query: "?noSpeculation=1", graphics: "enhanced", motion: true, speculation: false },
  { query: "?noMotion=1", graphics: "enhanced", motion: false, speculation: false },
  { query: "?graphics=compatible&noSpeculation=1&noMotion=1", graphics: "compatible", motion: false, speculation: false },
  { query: "", graphics: "compatible", motion: true, speculation: false, unsupported: true },
  { query: "?noPatterns=1", graphics: "enhanced", motion: true, speculation: false, noPatterns: true },
  { query: "?noGradients=1", graphics: "enhanced", motion: true, speculation: false, noGradients: true },
  { query: "?renderer=split", graphics: "enhanced", motion: true, speculation: false, split: true },
  { query: "?renderer=split&graphics=compatible", graphics: "compatible", motion: true, speculation: false, split: true },
  { query: "?noBoard=1", graphics: "enhanced", motion: true, speculation: false, noBoard: true },
  { query: "?noGradients=1&graphics=compatible", graphics: "compatible", motion: true, speculation: false, noGradients: true },
  { query: "?renderer=pixi", graphics: "enhanced", motion: true, speculation: false, pixi: true },
  { query: "?renderer=pixi&graphics=compatible&noMotion=1&noSpeculation=1", graphics: "compatible", motion: false, speculation: false, pixi: true },
];

const plate = (id, flavor, quantity) => ({ id, slices: Array.from({ length: quantity }, () => ({ cakeTypeId: flavor })) });
const fixture = {
  slots: Array.from({ length: 20 }, (_, index) => ({
    id: String.fromCharCode(97 + Math.floor(index / 4)) + index % 4,
    row: Math.floor(index / 4), column: index % 4,
    plate: index === 5 ? plate("mint-five", "mint", 5) : null,
  })),
  tray: [plate("mint-one", "mint", 1), plate("lemon-two", "lemon", 2), plate("red-two", "strawberry", 2)],
  score: 0, cakesCleared: 0, status: "playing", randomSeed: 42,
};

const browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let expectedState;
let expectedWells;
try {
  for (const variant of variants) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "no-preference",
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(({ game, unsupported, pixi }) => {
        localStorage.setItem("cake-slice-puzzle:v1", JSON.stringify(game));
        localStorage.setItem("cake-slice-puzzle:high-score:v1", "22600");

        const NativeWorker = window.Worker;
        window.diagnosticWorkerCommands = [];
        window.diagnosticWorkerStarts = 0;
        window.Worker = class extends NativeWorker {
          constructor(...args) {
            super(...args);
            window.diagnosticWorkerStarts++;
          }
          postMessage(message, ...args) {
            window.diagnosticWorkerCommands.push(message.type);
            return super.postMessage(message, ...args);
          }
        };
        if (pixi) {
          window.diagnosticDrawCalls = 0;
          for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
            if (!Context) continue;
            for (const method of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
              const original = Context.prototype[method];
              if (typeof original !== "function") continue;
              Context.prototype[method] = function (...args) {
                window.diagnosticDrawCalls++;
                return original.apply(this, args);
              };
            }
          }
        }
        if (unsupported) {
          const supports = CSS.supports.bind(CSS);
          CSS.supports = (...args) => args[0] === "filter" ? false : supports(...args);
        }
      }, { game: fixture, unsupported: variant.unsupported ?? false, pixi: variant.pixi ?? false });
      const label = variant.unsupported ? "automatic fallback" : variant.query || "automatic";
      await page.goto(url + (variant.query ? variant.query + "&profile=legacy" : "?profile=legacy"));
      await page.locator(".board").waitFor({ state: "visible" });
      if (!variant.noBoard) await page.locator(".board-slot").first().waitFor({ state: "visible" });
      assert.equal(await page.locator("html").getAttribute("data-graphics"), variant.graphics, label);
      assert.equal(await page.locator("html").getAttribute("data-motion"), variant.motion ? "system" : "off", label);

      if (!variant.debug) {
        assert.equal(await page.locator("#performance-debug").count(), 0, label);
        assert.equal(await page.evaluate(() => sessionStorage.getItem("cake-performance-report:v1")), null, label);
      }
      if (variant.noBoard) {
        assert.equal(await page.locator(".board svg, .board .board-slot").count(), 0, label);
        assert.equal(await page.locator(".board-diagnostic-placeholder").count(), 1, label);
        assert.equal(await page.locator(".tray-plate").count(), 3, label);
        assert.equal(await page.locator(".hud__value").innerText(), "0", label);
        assert.deepEqual(await page.evaluate(() => window.diagnosticWorkerCommands), [], label);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1"))), fixture);
        assert.deepEqual(errors, [], label + ": page errors");
        console.log(label + ": no board artwork or input, HUD/tray retained; no startup speculation");
        continue;
      }
      if (variant.pixi) {
        await page.locator(".board-pixi[data-state=ready] canvas").waitFor({ state: "visible" });
        await page.locator(".board[aria-busy=false]").waitFor({ state: "visible" });
        assert.equal(await page.locator(".board svg").count(), 0, label + ": no board SVG");
        assert.equal(await page.locator(".board canvas").count(), 1, label);
        assert.equal(await page.locator(".board-slot").count(), 20, label);
        assert.ok(await page.evaluate(() => window.diagnosticDrawCalls > 0), label + ": actual WebGL draw");
        const canvasSize = async () => page.locator(".board canvas").evaluate((canvas) => ({
          width: canvas.width, height: canvas.height,
          cssWidth: canvas.getBoundingClientRect().width,
          boardWidth: canvas.closest(".board").getBoundingClientRect().width,
        }));
        const initialSize = await canvasSize();
        assert.ok(initialSize.width > 0 && initialSize.height > 0, label);
        assert.ok(Math.abs(initialSize.cssWidth - initialSize.boardWidth) < 1, label);
        await page.setViewportSize({ width: 320, height: 568 });
        await page.waitForFunction((width) => document.querySelector(".board canvas").width !== width, initialSize.width);
        const resized = await canvasSize();
        assert.ok(Math.abs(resized.cssWidth - resized.boardWidth) < 1, label + ": resized alignment");
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction((width) => document.querySelector(".board canvas").width === width, initialSize.width);
      } else {
      const artwork = await page.evaluate(async () => {
        const board = document.querySelector(".board");
        const rect = board.getBoundingClientRect();
        const round = (value) => Math.round(value * 10) / 10;
        const wells = [...board.querySelectorAll('path[fill="#fff8ed"]')].map((node) => {
          const box = node.getBoundingClientRect();
          return [round(box.x - rect.x), round(box.y - rect.y), round(box.width), round(box.height)];
        }).sort((left, right) => left[1] - right[1] || left[0] - right[0]);
        const splitRoots = [...board.querySelectorAll('svg.board-split-art[data-kind="plate"]')];
        const trayImage = document.querySelector(".tray__surface");
        const backgroundUrl = getComputedStyle(document.body).backgroundImage.match(/url\("?(.*?)"?\)/)?.[1];
        const assets = await Promise.all([trayImage.currentSrc || trayImage.src, backgroundUrl].map(async (asset) => {
          const text = await (await fetch(asset)).text();
          return new DOMParser().parseFromString(text, "image/svg+xml");
        }));
        return {
          patterns: document.querySelectorAll("svg pattern").length,
          patternUses: document.querySelectorAll('svg [fill$="-crumbs)"]').length,
          gradients: document.querySelectorAll("svg linearGradient, svg radialGradient").length,
          assetGradients: assets.reduce((count, asset) => count + asset.querySelectorAll("linearGradient, radialGradient").length, 0),
          splitRoots: splitRoots.length,
          bounded: splitRoots.every((node) => node.getBoundingClientRect().width < rect.width / 2),
          sharedPaths: board.querySelectorAll(".board-scene path").length,
          wells,
        };
      });
      assert.equal(artwork.patterns === 0 && artwork.patternUses === 0, variant.noPatterns === true, label + ": crumb patterns");
      assert.equal(artwork.gradients === 0 && artwork.assetGradients === 0, variant.noGradients === true, label + ": SVG gradients");
      assert.equal(artwork.splitRoots, variant.split ? 20 : 0, label + ": independent SVG roots");
      if (variant.split) {
        assert.ok(artwork.bounded, label + ": SVG roots must be smaller than the board");
        assert.equal(artwork.sharedPaths, 3, label + ": tabletop only in shared root");
      }
      assert.equal(artwork.wells.length, 19, label + ": visible empty wells");
      if (expectedWells === undefined) expectedWells = artwork.wells;
      else {
        for (let index = 0; index < expectedWells.length; index++) {
          for (let coordinate = 0; coordinate < 4; coordinate++) {
            assert.ok(Math.abs(artwork.wells[index][coordinate] - expectedWells[index][coordinate]) < 1, label + ": projected well alignment");
          }
        }
      }

      }
      const filters = await page.evaluate(async () => {
        const image = document.querySelector(".tray__surface");
        const source = await (await fetch(image.currentSrc || image.src)).text();
        const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
        return {
          definitions: document.querySelectorAll("svg filter").length,
          references: document.querySelectorAll("svg [filter]").length,
          css: getComputedStyle(image).filter,
          asset: parsed.querySelectorAll("filter, [filter]").length,
        };
      });
      if (variant.graphics === "compatible") {
        assert.deepEqual(filters, { definitions: 0, references: 0, css: "none", asset: 0 }, label);
        assert.equal(await page.evaluate(() => [...document.querySelectorAll("*")].every((node) => getComputedStyle(node).filter === "none")), true, label);
      } else {
        assert.ok(filters.definitions > 0 && filters.references > 0 && filters.css !== "none" && filters.asset > 0, label);
      }
      const before = await page.evaluate(() => ({ starts: window.diagnosticWorkerStarts, commands: window.diagnosticWorkerCommands }));
      if (variant.speculation) assert.ok(before.commands.includes("schedule"), label);
      else assert.deepEqual(before, { starts: 0, commands: [] }, label);

      if (!variant.motion) {
        assert.equal(await page.locator(".hud__value").evaluate((node) => getComputedStyle(node).animationName), "none", label);
        assert.equal(await page.evaluate(() => document.getAnimations().length), 0, label);
      }
      await page.getByRole("button", { name: "Empty slot, row 2, column 1", exact: true }).click();
      if (variant.motion) {
        await page.locator(".board--animating").waitFor({ state: "visible" });
        await page.locator(".activation-wave").waitFor({ state: "visible" });
        assert.equal(await page.locator(".activation-wave__ring[data-distance=\"0\"][data-slot=\"b0\"][data-flavor=\"mint\"]").count(), 1, label + ": activation origin");
        assert.equal(await page.locator(".activation-wave__ring[data-distance=\"1\"][data-slot=\"b1\"][data-flavor=\"mint\"]").count(), 1, label + ": connected neighbor");
        assert.equal(await page.locator(".activation-wave__ring").count(), 2, label + ": only matching component");
        const fade = await page.locator(".activation-wave").evaluate(async (wave) => {
          const ring = wave.querySelector('.activation-wave__ring[data-distance="1"]');
          const animation = ring?.getAnimations()[0];
          const effect = animation?.effect;
          if (!ring || !animation || !effect) throw new Error("Missing activation animation");
          const keyframes = effect.getKeyframes();
          const duration = effect.getTiming().duration;
          // Observe the phase boundary in the page, not through polling the
          // short rotation beat from the Playwright process.
          if (wave.dataset.phase === "activate") {
            await new Promise((resolve, reject) => {
              const observer = new MutationObserver(() => {
                if (wave.dataset.phase !== "rotate") return;
                observer.disconnect();
                clearTimeout(timeout);
                resolve();
              });
              const timeout = setTimeout(() => {
                observer.disconnect();
                reject(new Error("Activation overlay did not survive into rotation"));
              }, 1500);
              observer.observe(wave, { attributes: true, attributeFilter: ["data-phase"] });
            });
          }
          return {
            duration,
            opacity: keyframes.map(frame => Number(frame.opacity)),
            sameRing: wave.querySelector('.activation-wave__ring[data-distance="1"]') === ring,
            sameAnimation: ring.getAnimations().includes(animation),
            phase: wave.dataset.phase,
          };
        });
        assert.equal(fade.duration, 280, label + ": longer ring fade");
        assert.deepEqual(fade.opacity, [0, .9, .9, .28, 0], label + ": gradual opacity decay");
        assert.equal(fade.phase, "rotate", label);
        assert.ok(fade.sameRing && fade.sameAnimation, label + ": fade continues without remount or restart");
        await page.locator(".activation-wave").waitFor({ state: "detached" });
      }
      if (variant.split) await page.locator('.board-split-art[data-kind="flight"]').first().waitFor({ state: "visible" });
      if (variant.pixi && variant.motion) {
        const reward = page.locator(".board-pixi-reward");
        await reward.waitFor({ state: "visible" });
        assert.equal(await reward.innerText(), "+100", label + ": clear reward");
      }
      await page.waitForFunction(() => document.querySelector(".hud__value")?.textContent === "100");
      await page.locator(".board[aria-busy=false]").waitFor({ state: "visible" });
      const after = await page.evaluate(() => ({
        game: JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")),
        highScore: JSON.parse(localStorage.getItem("cake-slice-puzzle:high-score:v1")),
        commands: window.diagnosticWorkerCommands,
        activeAnimations: document.getAnimations().length,
      }));
      assert.ok(after.commands.includes("resolve"), label + ": actual worker resolution");
      if (!variant.speculation) assert.ok(after.commands.every((command) => command === "resolve"), label);
      if (!variant.motion) assert.equal(after.activeAnimations, 0, label);
      assert.equal(after.game.score, 100, label);
      assert.equal(after.highScore, 22600, label);
      if (expectedState === undefined) expectedState = after.game;
      else assert.deepEqual(after.game, expectedState, label + ": same logical result");
      if (variant.pixi) {
        assert.equal(await page.locator(".board-pixi").getAttribute("data-state"), "ready", label);
        assert.equal(await page.locator(".board svg").count(), 0, label);
      }
      if (variant.debug) {
        const panel = page.locator("#performance-debug");
        await panel.waitFor({ state: "visible" });
        await panel.locator("summary").click();
        await panel.getByRole("button", { name: "Snapshot", exact: true }).click();
        const firstReport = JSON.parse(await panel.getByLabel("Performance report").inputValue());
        assert.equal(firstReport.pendingOwnedFrames, 0, label);
        assert.equal(firstReport.counters["speculation.scheduled"] ?? 0, 0, label);
        assert.equal(firstReport.counters["resolve.requested"], 1, label);
        assert.equal(firstReport.counters["resolve.completed"], 1, label);
        await page.waitForTimeout(350);
        await panel.getByRole("button", { name: "Snapshot", exact: true }).click();
        const secondReport = JSON.parse(await panel.getByLabel("Performance report").inputValue());
        for (const key of ["raf.requested", "raf.executed", "pixi.draws", "pixi.tabletopBuilds", "pixi.slotGeometryBuilds", "svg.plateBuilds", "svg.cakeBuilds", "worker.slices"]) {
          assert.equal(secondReport.counters[key] ?? 0, firstReport.counters[key] ?? 0, label + ": idle " + key);
        }
        if (variant.pixi) assert.equal(secondReport.counters["pixi.tabletopBuilds"], 1, label);
        assert.equal(secondReport.events.length, 0, label);
      }
      assert.deepEqual(errors, [], label + ": page errors");
      console.log(label + ": graphics, motion, worker and persistence verified");
    } finally {
      await context.close();
    }
  }

  // Controlled transport: immediate activation precedes a delayed exact reply;
  // hiding terminates the worker and resuming recreates the same request.
  const lifecycleContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  try {
    const page = await lifecycleContext.newPage();
    await page.addInitScript(game => {
      localStorage.setItem("cake-slice-puzzle:v1", JSON.stringify(game));
      window.testWorkers = [];
      let hidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" });
      window.setTestHidden = value => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.Worker = class extends EventTarget {
        constructor() { super(); this.commands = []; this.terminated = false; window.testWorkers.push(this); }
        postMessage(command) { this.commands.push(command); }
        terminate() { this.terminated = true; }
        reply(message) { this.dispatchEvent(new MessageEvent("message", { data: message })); }
      };
    }, fixture);
    await page.goto(url + "?profile=legacy&debug=1");
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.equal(await page.evaluate(() => window.testWorkers.length), 0);
    await page.getByRole("button", { name: "Empty slot, row 2, column 1", exact: true }).click();
    await page.locator('.activation-wave[data-phase="pending"]').waitFor();
    assert.equal(await page.locator('.activation-wave__ring').count(), 2);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).score), 0);
    await page.evaluate(() => window.setTestHidden(true));
    await page.locator(".activation-wave").waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.testWorkers[0].terminated), true);
    const reply = { type: "resolved", id: 1, candidates: [{ cakeTypeId: "mint", targetSlotId: "b1", completesCake: true, targetExistingCount: 5, targetFreeCapacity: 1, transfers: [{ type: "transfer", sourceSlotId: "b0", targetSlotId: "b1", cakeTypeId: "mint", sliceCount: 1 }] }] };
    await page.evaluate(message => window.testWorkers[0].reply(message), reply);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).score), 0);
    await page.evaluate(() => window.setTestHidden(false));
    assert.equal(await page.evaluate(() => window.testWorkers.length), 2);
    assert.deepEqual(await page.evaluate(() => window.testWorkers[0].commands[0]), await page.evaluate(() => window.testWorkers[1].commands[0]));
    await page.evaluate(message => { window.testWorkers[0].reply(message); window.testWorkers[1].reply(message); window.testWorkers[1].reply(message); }, reply);
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).score), 100);
    await page.getByRole("button", { name: "Undo last move" }).click();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).score), 0);
    assert.equal(await page.getByRole("button", { name: "Undo last move" }).isDisabled(), true);
    console.log("Lifecycle: immediate pending activation, hidden termination and exactly-once resume verified");
  } finally { await lifecycleContext.close(); }

  // Deferred occupancy validation, rapid input and real renderer interaction.
  const queueContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  try {
    const page = await queueContext.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(game => {
      localStorage.setItem("cake-slice-puzzle:v1", JSON.stringify(game));
      window.testQueueWorkers = [];
      let hidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" });
      window.setQueueHidden = value => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.Worker = class extends EventTarget {
        constructor() { super(); this.commands = []; this.terminated = false; window.testQueueWorkers.push(this); }
        postMessage(command) { this.commands.push(command); }
        terminate() { this.terminated = true; }
        reply(message) { this.dispatchEvent(new MessageEvent("message", { data: message })); }
      };
    }, fixture);
    await page.goto(url);
    await page.locator(".board[aria-busy=false]").waitFor();
    await page.locator('[data-slot-id="b0"]').click();
    await page.locator('.activation-wave[data-phase="pending"]').waitFor();
    assert.equal(await page.locator('[data-slot-id="b1"]').isEnabled(), true, "currently occupied slot must accept a queued command");
    await page.locator('[data-slot-id="b1"]').click();
    assert.equal(await page.locator('[data-plate-id="lemon-two"]').isDisabled(), true);
    assert.equal(await page.locator('[data-slot-id="b1"] .board-slot__queue').innerText(), "1");
    await page.locator('[data-slot-id="a3"]').click();
    assert.equal(await page.locator('[data-slot-id="a3"] .board-slot__queue').innerText(), "2");
    assert.equal(await page.evaluate(() => window.testQueueWorkers[0].commands.length), 1);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).score), 0);
    await page.evaluate(() => window.setQueueHidden(true));
    assert.equal(await page.evaluate(() => window.testQueueWorkers[0].terminated), true);
    await page.evaluate(() => window.setQueueHidden(false));
    assert.equal(await page.evaluate(() => window.testQueueWorkers.length), 2);
    const reply = { type: "resolved", id: 1, candidates: [{ cakeTypeId: "mint", targetSlotId: "b1", completesCake: true, targetExistingCount: 5, targetFreeCapacity: 1, transfers: [{ type: "transfer", sourceSlotId: "b0", targetSlotId: "b1", cakeTypeId: "mint", sliceCount: 1 }] }] };
    await page.evaluate(message => { window.testQueueWorkers[0].reply(message); window.testQueueWorkers[1].reply(message); }, reply);
    await page.locator(".board[aria-busy=false]").waitFor();
    const game = await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")));
    assert.equal(game.score, 100);
    assert.equal(game.slots.find(slot => slot.id === "b1").plate.id, "lemon-two");
    assert.equal(game.slots.find(slot => slot.id === "a3").plate.id, "red-two");
    assert.equal(game.tray.length, 3, "refill only after actual third placement");
    assert.equal(await page.locator(".board-slot__queue, .tray-plate__queue").count(), 0);
    assert.equal(await page.locator(".placement-rejections").count(), 0);
    assert.deepEqual(errors, []);
    console.log("Queued placement: occupied target accepted before result, hidden pause/resume, FIFO and refill verified");
  } finally { await queueContext.close(); }

  // Repeated destination: the first queued plate takes it, the second is
  // rejected only at execution and its reservation is released.
  const rejectionContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  try {
    const page = await rejectionContext.newPage();
    await page.addInitScript(game => localStorage.setItem("cake-slice-puzzle:v1", JSON.stringify(game)), fixture);
    await page.goto(url);
    await page.locator(".board[aria-busy=false]").waitFor();
    await page.locator('[data-slot-id="b0"]').click();
    await page.locator(".board[aria-busy=true]").waitFor();
    await page.locator('[data-slot-id="b1"]').click();
    await page.locator('[data-slot-id="b1"]').click();
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.equal(await page.locator(".placement-rejections").innerText(), "Could not place at row 2, column 2: still occupied. Plate released.");
    assert.equal(await page.locator('[data-plate-id="red-two"]').isEnabled(), true);
    assert.equal(await page.locator('[data-plate-id="red-two"]').getAttribute("aria-pressed"), "true");
    const game = await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")));
    assert.equal(game.slots.find(slot => slot.id === "b1").plate.id, "lemon-two");
    assert.deepEqual(game.tray.map(plate => plate.id), ["red-two"]);
    await page.locator('[data-slot-id="a3"]').click();
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1")).slots.find(slot => slot.id === "a3").plate.id), "red-two");
    console.log("Queued placement: repeated target rejected at execution, plate reusable");
  } finally { await rejectionContext.close(); }

  // Complete playable profiles only. The stable profile is the actual default.
  const profileContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  try {
    const page = await profileContext.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(game => {
      if (!sessionStorage.getItem("profile-seeded")) {
        localStorage.setItem("cake-slice-puzzle:v1", JSON.stringify(game));
        localStorage.setItem("cake-slice-puzzle:high-score:v1", "22600");
        sessionStorage.setItem("profile-seeded", "1");
      }
    }, fixture);
    await page.goto(url + "?diagnostics=1");
    await page.getByRole("heading", { name: "Rendering options" }).waitFor();
    assert.equal(await page.locator(".game-shell, canvas, svg, form, input, select").count(), 0);
    assert.equal(await page.getByRole("link").count(), 3);
    await page.getByRole("link", { name: "Play — new rendering" }).click();
    await page.locator(".board-pixi[data-state=ready] canvas").waitFor();
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.equal(await page.locator("html").getAttribute("data-render-profile"), "stable");
    assert.equal(await page.locator(".game-shell").evaluate(node => getComputedStyle(node).position), "fixed");
    assert.equal(await page.locator(".game-shell").evaluate(node => getComputedStyle(node, "::before").content), "none");
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue("--app-height")), "");
    assert.match(await page.evaluate(() => getComputedStyle(document.body).backgroundImage), /gradient/);
    assert.equal(await page.locator(".board canvas").count(), 1);
    assert.equal(await page.locator(".board svg, .tray svg, .tray__surface, #diagnostic-cycler").count(), 0);
    assert.equal(await page.locator(".tray-plate .plate img").count(), 3);
    await page.waitForFunction(() => [...document.querySelectorAll(".tray-plate .plate img")].every(img => img.complete && img.naturalWidth > 0));
    // The full composition remains playable, including normal animation, score and persistence.
    await page.getByRole("button", { name: "Empty slot, row 2, column 1", exact: true }).click();
    await page.locator(".board[aria-busy=false]").waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1"))), expectedState);
    for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(() => {
        const board = document.querySelector(".board");
        const canvas = board.querySelector("canvas");
        return Math.abs(canvas.width / 2 - board.clientWidth) <= 1 && Math.abs(canvas.height / 2 - board.clientHeight) <= 1;
      });
      const bounds = await page.locator(".game-shell").boundingBox();
      assert.ok(bounds.width <= viewport.width + 1 && bounds.height <= viewport.height + 1);
    }
    await page.goto(url + "?diagnostics=1");
    await page.getByRole("link", { name: "Play — previous rendering" }).click();
    await page.locator(".board-scene").waitFor();
    assert.equal(await page.locator("html").getAttribute("data-render-profile"), "legacy");
    assert.equal(await page.locator(".board canvas").count(), 0);
    assert.equal(await page.locator(".tray-plate svg").count(), expectedState.tray.length);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:v1"))), expectedState);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cake-slice-puzzle:high-score:v1"))), 22600);
    assert.deepEqual(errors, []);
    console.log("Playable profiles: stable composition, image previews, resize, exact result and legacy save compatibility verified");
  } finally { await profileContext.close(); }
} finally {
  await browser.close();
}
