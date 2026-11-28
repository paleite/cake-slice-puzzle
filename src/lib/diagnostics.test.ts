import { describe, expect, it } from "vitest";
import { readDiagnostics } from "./diagnostics";

describe("diagnostic URL flags", () => {
  it("uses filter capability detection only when no graphics override is provided", () => {
    expect(readDiagnostics("", true)).toEqual({ graphics: "enhanced", noMotion: false, speculationEnabled: true });
    expect(readDiagnostics("", false).graphics).toBe("compatible");
    expect(readDiagnostics("?graphics=unknown", false).graphics).toBe("compatible");
    expect(readDiagnostics("?graphics=enhanced", false).graphics).toBe("enhanced");
    expect(readDiagnostics("?graphics=compatible", true).graphics).toBe("compatible");
  });

  it("keeps each experimental flag independent, and allows combinations", () => {
    expect(readDiagnostics("?noSpeculation=1", true)).toEqual({ graphics: "enhanced", noMotion: false, speculationEnabled: false });
    expect(readDiagnostics("?noMotion=1", true)).toEqual({ graphics: "enhanced", noMotion: true, speculationEnabled: true });
    expect(readDiagnostics("?graphics=compatible&noSpeculation=1&noMotion=1", true)).toEqual({
      graphics: "compatible", noMotion: true, speculationEnabled: false,
    });
    expect(readDiagnostics("?noMotion=0&noSpeculation=false", true)).toEqual(readDiagnostics("", true));
  });
});
