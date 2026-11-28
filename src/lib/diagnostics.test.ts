import { describe, expect, it } from "vitest";
import { readDiagnostics } from "./diagnostics";

const defaults = { graphics: "enhanced", noMotion: false, speculationEnabled: true, noPatterns: false, noGradients: false, renderer: "shared", noBoard: false };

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
