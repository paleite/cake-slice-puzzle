export type GraphicsMode = "enhanced" | "compatible";

export type Diagnostics = Readonly<{
  graphics: GraphicsMode;
  noMotion: boolean;
  speculationEnabled: boolean;
}>;

/** URL overrides are per page load, never written to the saved game or storage. */
export function readDiagnostics(search: string, supportsFilters: boolean): Diagnostics {
  const parameters = new URLSearchParams(search);
  const requestedGraphics = parameters.get("graphics");
  const graphics = requestedGraphics === "compatible" || requestedGraphics === "enhanced"
    ? requestedGraphics
    : supportsFilters ? "enhanced" : "compatible";
  return {
    graphics,
    noMotion: parameters.get("noMotion") === "1",
    speculationEnabled: parameters.get("noSpeculation") !== "1",
  };
}

/** Capability detection, not a GPU reliability test. No user-agent or GPU sniffing. */
function supportsGraphicsFilters(): boolean {
  return typeof CSS !== "undefined"
    && CSS.supports?.("filter", "drop-shadow(0 1px 1px #000)") === true
    && typeof SVGFEGaussianBlurElement !== "undefined";
}

// Read once before the store schedules work or React renders any SVG.
export const diagnostics = readDiagnostics(
  typeof window === "undefined" ? "" : window.location.search,
  supportsGraphicsFilters(),
);

export const enhancedGraphics = diagnostics.graphics === "enhanced";
