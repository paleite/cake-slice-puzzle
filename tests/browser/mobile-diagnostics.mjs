import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.env.GAME_URL ?? "http://127.0.0.1:4173/cake-slice-puzzle/";
const variants = [
  { query: "", graphics: "enhanced", motion: true, speculation: true },
  { query: "?graphics=enhanced", graphics: "enhanced", motion: true, speculation: true },
  { query: "?graphics=compatible", graphics: "compatible", motion: true, speculation: true },
  { query: "?noSpeculation=1", graphics: "enhanced", motion: true, speculation: false },
  { query: "?noMotion=1", graphics: "enhanced", motion: false, speculation: true },
  { query: "?graphics=compatible&noSpeculation=1&noMotion=1", graphics: "compatible", motion: false, speculation: false },
  { query: "", graphics: "compatible", motion: true, speculation: true, unsupported: true },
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

const browser = await chromium.launch({ headless: true });
let expectedState;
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
      await page.addInitScript(({ game, unsupported }) => {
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
        if (unsupported) {
          const supports = CSS.supports.bind(CSS);
          CSS.supports = (...args) => args[0] === "filter" ? false : supports(...args);
        }
      }, { game: fixture, unsupported: variant.unsupported ?? false });
      const label = variant.unsupported ? "automatic fallback" : variant.query || "automatic";
      await page.goto(url + variant.query);
      await page.locator(".board-slot").first().waitFor({ state: "visible" });
      assert.equal(await page.locator("html").getAttribute("data-graphics"), variant.graphics, label);
      assert.equal(await page.locator("html").getAttribute("data-motion"), variant.motion ? "system" : "off", label);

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
      if (variant.motion) await page.locator(".board--animating").waitFor({ state: "visible" });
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
      assert.deepEqual(errors, [], label + ": page errors");
      console.log(label + ": graphics, motion, worker and persistence verified");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
