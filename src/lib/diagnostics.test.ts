import { describe, expect, it } from "vitest";
import { readDiagnostics } from "./diagnostics";

const defaults = { graphics: "enhanced", noMotion: false, debug: false, speculationEnabled: false, noPatterns: false, noGradients: false, renderer: "shared", noBoard: false, noBackground: false, noCountertop: false, noOverlay: false, noShadows: false, noTray: false, noHud: false, noViewportSync: false, noServiceWorker: false, minimal: false, pixelRatio: null };

describe("diagnostic URL flags", () => {
  it("uses filter capability detection only when no graphics override is provided", () => {
    expect(readDiagnostics("", true)).toEqual(defaults);
    expect(readDiagnostics("", false).graphics).toBe("compatible");
    expect(readDiagnostics("?graphics=unknown", false).graphics).toBe("compatible");
    expect(readDiagnostics("?graphics=enhanced", false).graphics).toBe("enhanced");
    expect(readDiagnostics("?graphics=compatible", true).graphics).toBe("compatible");
  });

  it("keeps each experimental flag independent, and allows combinations", () => {
    expect(readDiagnostics("?noSpeculation=1", true)).toEqual({ ...defaults, speculationEnabled: false });
    expect(readDiagnostics("?noMotion=1", true)).toEqual({ ...defaults, noMotion: true });
    expect(readDiagnostics("?graphics=compatible&noSpeculation=1&noMotion=1", true)).toEqual({
      ...defaults, graphics: "compatible", noMotion: true, speculationEnabled: false,
    });
    expect(readDiagnostics("?noMotion=0&noSpeculation=false", true)).toEqual(readDiagnostics("", true));
  });
  it("isolates patterns, gradients, split surfaces and board removal", () => {
    expect(readDiagnostics("?noPatterns=1", true)).toEqual({ ...defaults, noPatterns: true });
    expect(readDiagnostics("?noGradients=1", true)).toEqual({ ...defaults, noGradients: true });
    expect(readDiagnostics("?renderer=split", true)).toEqual({ ...defaults, renderer: "split" });
    expect(readDiagnostics("?renderer=pixi", true)).toEqual({ ...defaults, renderer: "pixi" });
    expect(readDiagnostics("?renderer=svg", true)).toEqual(defaults);
    expect(readDiagnostics("?renderer=pixi&noMotion=1&noSpeculation=1", true)).toEqual({ ...defaults, renderer: "pixi", noMotion: true, speculationEnabled: false });
    expect(readDiagnostics("?noBoard=1", true)).toEqual({ ...defaults, noBoard: true });
    expect(readDiagnostics("?renderer=split&graphics=compatible", true)).toEqual({ ...defaults, renderer: "split", graphics: "compatible" });
    expect(readDiagnostics("?renderer=other&noBoard=0", true)).toEqual(defaults);
  });
});

it("applies cycler presets without leaking options between modes", () => {
  expect(readDiagnostics("?diagnostic=0", true)).toEqual({ ...defaults, minimal: true });
  expect(readDiagnostics("?diagnostic=1", true)).toEqual(defaults);
  expect(readDiagnostics("?diagnostic=2", true)).toEqual({ ...defaults, noBackground: true });
  expect(readDiagnostics("?diagnostic=3", true)).toEqual({ ...defaults, noViewportSync: true });
  expect(readDiagnostics("?diagnostic=4", true)).toEqual({ ...defaults, noTray: true });
  expect(readDiagnostics("?diagnostic=5", true)).toEqual({ ...defaults, noHud: true });
  expect(readDiagnostics("?diagnostic=6", true)).toEqual({ ...defaults, noBoard: true });
  expect(readDiagnostics("?diagnostic=7", true)).toEqual({ ...defaults, noServiceWorker: true });
  expect(readDiagnostics("?diagnostic=8", true)).toEqual({ ...defaults, renderer: "pixi" });
  expect(readDiagnostics("?diagnostic=9", true)).toEqual({ ...defaults, renderer: "pixi", pixelRatio: 1 });
  expect(readDiagnostics("?diagnostic=99", true)).toEqual(defaults);
  expect(readDiagnostics("?diagnostic=2&noBackground=0", true)).toEqual(defaults);
});

it("isolates countertop, fixed overlay and CSS shadows independently", () => {
  expect(readDiagnostics("?noCountertop=1", true)).toEqual({ ...defaults, noCountertop: true });
  expect(readDiagnostics("?noOverlay=1", true)).toEqual({ ...defaults, noOverlay: true });
  expect(readDiagnostics("?noShadows=1", true)).toEqual({ ...defaults, noShadows: true });
  expect(readDiagnostics("?diagnosticTest=1&renderer=pixi&noOverlay=1&pixelRatio=1", true)).toEqual({ ...defaults, renderer: "pixi", noOverlay: true, pixelRatio: 1 });
});

it("defaults to actual-only work and keeps debug and legacy speculation independent", () => {
  expect(readDiagnostics("?debug=1", true)).toEqual({ ...defaults, debug: true });
  expect(readDiagnostics("?debug=0&speculation=invalid", true)).toEqual(defaults);
  expect(readDiagnostics("?speculation=1", true)).toEqual({ ...defaults, speculationEnabled: true });
  expect(readDiagnostics("?speculation=1&noSpeculation=1&debug=1", true)).toEqual({ ...defaults, debug: true });
});
