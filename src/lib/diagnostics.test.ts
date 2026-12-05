import { describe, expect, it } from "vitest";

import { readDiagnostics } from "./diagnostics";

const defaults = { profile: "legacy", graphics: "enhanced", noMotion: false, debug: false, speculationEnabled: false, noPatterns: false, noGradients: false, renderer: "shared", noBoard: false, noBackground: false, noCountertop: false, noOverlay: false, noShadows: false, noTray: false, noHud: false, noViewportSync: false, noServiceWorker: false, minimal: false, pixelRatio: null, flightSprites: false };

function readLegacy(search: string, supportsFilters: boolean) {
  const parameters = new URLSearchParams(search);
  parameters.set("profile", "legacy");
  return readDiagnostics(parameters.toString(), supportsFilters);
}

describe("diagnostic URL flags", () => {
  it("uses filter capability detection only when no graphics override is provided", () => {
    expect(readLegacy("", true)).toEqual(defaults);
    expect(readLegacy("", false).graphics).toBe("compatible");
    expect(readLegacy("?graphics=unknown", false).graphics).toBe("compatible");
    expect(readLegacy("?graphics=enhanced", false).graphics).toBe("enhanced");
    expect(readLegacy("?graphics=compatible", true).graphics).toBe("compatible");
  });

  it("keeps each experimental flag independent, and allows combinations", () => {
    expect(readLegacy("?noSpeculation=1", true)).toEqual({ ...defaults, speculationEnabled: false });
    expect(readLegacy("?noMotion=1", true)).toEqual({ ...defaults, noMotion: true });
    expect(readLegacy("?graphics=compatible&noSpeculation=1&noMotion=1", true)).toEqual({
      ...defaults, graphics: "compatible", noMotion: true, speculationEnabled: false,
    });
    expect(readLegacy("?noMotion=0&noSpeculation=false", true)).toEqual(readLegacy("", true));
  });
  it("isolates patterns, gradients, split surfaces and board removal", () => {
    expect(readLegacy("?noPatterns=1", true)).toEqual({ ...defaults, noPatterns: true });
    expect(readLegacy("?noGradients=1", true)).toEqual({ ...defaults, noGradients: true });
    expect(readLegacy("?renderer=split", true)).toEqual({ ...defaults, renderer: "split" });
    expect(readLegacy("?renderer=pixi", true)).toEqual({ ...defaults, renderer: "pixi" });
    expect(readLegacy("?renderer=svg", true)).toEqual(defaults);
    expect(readLegacy("?renderer=pixi&noMotion=1&noSpeculation=1", true)).toEqual({ ...defaults, renderer: "pixi", noMotion: true, speculationEnabled: false });
    expect(readLegacy("?noBoard=1", true)).toEqual({ ...defaults, noBoard: true });
    expect(readLegacy("?renderer=split&graphics=compatible", true)).toEqual({ ...defaults, renderer: "split", graphics: "compatible" });
    expect(readLegacy("?renderer=other&noBoard=0", true)).toEqual(defaults);
  });
});

it("applies cycler presets without leaking options between modes", () => {
  expect(readLegacy("?diagnostic=0", true)).toEqual({ ...defaults, minimal: true });
  expect(readLegacy("?diagnostic=1", true)).toEqual(defaults);
  expect(readLegacy("?diagnostic=2", true)).toEqual({ ...defaults, noBackground: true });
  expect(readLegacy("?diagnostic=3", true)).toEqual({ ...defaults, noViewportSync: true });
  expect(readLegacy("?diagnostic=4", true)).toEqual({ ...defaults, noTray: true });
  expect(readLegacy("?diagnostic=5", true)).toEqual({ ...defaults, noHud: true });
  expect(readLegacy("?diagnostic=6", true)).toEqual({ ...defaults, noBoard: true });
  expect(readLegacy("?diagnostic=7", true)).toEqual({ ...defaults, noServiceWorker: true });
  expect(readLegacy("?diagnostic=8", true)).toEqual({ ...defaults, renderer: "pixi" });
  expect(readLegacy("?diagnostic=9", true)).toEqual({ ...defaults, renderer: "pixi", pixelRatio: 1 });
  expect(readLegacy("?diagnostic=99", true)).toEqual(defaults);
  expect(readLegacy("?diagnostic=2&noBackground=0", true)).toEqual(defaults);
});

it("isolates countertop, fixed overlay and CSS shadows independently", () => {
  expect(readLegacy("?noCountertop=1", true)).toEqual({ ...defaults, noCountertop: true });
  expect(readLegacy("?noOverlay=1", true)).toEqual({ ...defaults, noOverlay: true });
  expect(readLegacy("?noShadows=1", true)).toEqual({ ...defaults, noShadows: true });
  expect(readLegacy("?diagnosticTest=1&renderer=pixi&noOverlay=1&pixelRatio=1", true)).toEqual({ ...defaults, renderer: "pixi", noOverlay: true, pixelRatio: 1 });
});

it("defaults to actual-only work and keeps debug and legacy speculation independent", () => {
  expect(readLegacy("?debug=1", true)).toEqual({ ...defaults, debug: true });
  expect(readLegacy("?debug=0&speculation=invalid", true)).toEqual(defaults);
  expect(readLegacy("?speculation=1", true)).toEqual({ ...defaults, speculationEnabled: true });
  expect(readLegacy("?speculation=1&noSpeculation=1&debug=1", true)).toEqual({ ...defaults, debug: true });
});

it("defaults to the fixed CSS shell and single Pixi board", () => {
  expect(readDiagnostics("", true)).toEqual({ ...defaults, profile: "stable", renderer: "pixi", noViewportSync: true });
  expect(readDiagnostics("?profile=legacy", true)).toEqual(defaults);
  expect(readDiagnostics("?renderer=svg", true)).toEqual({ ...defaults, profile: "stable", noViewportSync: true });
  expect(readDiagnostics("?diagnostic=1", true)).toEqual(defaults);
});

it("requires explicit opt-in for concept flight sprites", () => {
  expect(readDiagnostics("", true).flightSprites).toBe(false);
  expect(readDiagnostics("?flightSprites=1", true).flightSprites).toBe(true);
  expect(readDiagnostics("?flightSprites=0", true).flightSprites).toBe(false);
  expect(readDiagnostics("?flightSprites=true", true).flightSprites).toBe(false);
});
