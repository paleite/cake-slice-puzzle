import { diagnosticParameters } from "./diagnostic-modes";

export type GraphicsMode = "enhanced" | "compatible";

export type Diagnostics = Readonly<{
  profile: "stable" | "legacy";
  graphics: GraphicsMode;
  noMotion: boolean;
  debug: boolean;
  speculationEnabled: boolean;
  noPatterns: boolean;
  noGradients: boolean;
  renderer: "shared" | "split" | "pixi";
  noBoard: boolean;
  noBackground: boolean;
  noCountertop: boolean;
  noOverlay: boolean;
  noShadows: boolean;
  noTray: boolean;
  noHud: boolean;
  noViewportSync: boolean;
  noServiceWorker: boolean;
  minimal: boolean;
  pixelRatio: 1 | null;
  flightSprites: boolean;
}>;

/** URL overrides are per page load, never written to the saved game or storage. */
export function readDiagnostics(search: string, supportsFilters: boolean): Diagnostics {
  const parameters = diagnosticParameters(search);
  const profile = parameters.get("profile") === "legacy" ? "legacy" : "stable";
  const requestedGraphics = parameters.get("graphics");
  const requestedRenderer = parameters.get("renderer");
  const graphics = requestedGraphics === "compatible" || requestedGraphics === "enhanced"
    ? requestedGraphics
    : supportsFilters ? "enhanced" : "compatible";
  return {
    profile,
    graphics,
    noMotion: parameters.get("noMotion") === "1",
    debug: parameters.get("debug") === "1",
    // Legacy speculation is available only as an explicit comparison mode.
    speculationEnabled: parameters.get("speculation") === "1" && parameters.get("noSpeculation") !== "1",
    noPatterns: parameters.get("noPatterns") === "1",
    noGradients: parameters.get("noGradients") === "1",
    renderer: requestedRenderer === "split" || requestedRenderer === "pixi" ? requestedRenderer : requestedRenderer === "svg" || profile === "legacy" ? "shared" : "pixi",
    noBoard: parameters.get("noBoard") === "1",
    noBackground: parameters.get("noBackground") === "1",
    noCountertop: parameters.get("noCountertop") === "1",
    noOverlay: parameters.get("noOverlay") === "1",
    noShadows: parameters.get("noShadows") === "1",
    noTray: parameters.get("noTray") === "1",
    noHud: parameters.get("noHud") === "1",
    noViewportSync: profile === "stable" || parameters.get("noViewportSync") === "1",
    noServiceWorker: parameters.get("noServiceWorker") === "1",
    minimal: parameters.get("minimal") === "1",
    pixelRatio: parameters.get("pixelRatio") === "1" ? 1 : null,
    flightSprites: parameters.get("flightSprites") === "1",
  };
}

/** Capability detection, not a GPU reliability test. No user-agent or GPU sniffing. */
function supportsGraphicsFilters(): boolean {
  return typeof CSS !== "undefined"
    && (CSS as Partial<typeof CSS>).supports?.("filter", "drop-shadow(0 1px 1px #000)") === true
    && typeof SVGFEGaussianBlurElement !== "undefined";
}

// Read once before the store schedules work or React renders any SVG.
export const diagnostics = readDiagnostics(
  typeof window === "undefined" ? "" : window.location.search,
  supportsGraphicsFilters(),
);

export const enhancedGraphics = diagnostics.graphics === "enhanced";
