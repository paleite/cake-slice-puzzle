/** Each mode starts from the normal configuration unless explicitly combined. */
export const DIAGNOSTIC_MODES = [
  { name: "Plain HTML", flags: "minimal=1", description: "No React, game, SVG, WebGL, worker or app CSS." },
  { name: "Original game", flags: "", description: "Default SVG game (actual-only resolution); reference result." },
  { name: "No background", flags: "noBackground=1", description: "Remove both fullscreen SVG backgrounds." },
  { name: "CSS viewport", flags: "noViewportSync=1", description: "Use CSS viewport sizing without JavaScript height updates." },
  { name: "No tray", flags: "noTray=1", description: "Omit cake selection artwork; observe only." },
  { name: "No HUD", flags: "noHud=1", description: "Omit score and controls." },
  { name: "No board", flags: "noBoard=1", description: "Omit board artwork and hit targets." },
  { name: "No worker update", flags: "noServiceWorker=1", description: "Skip service worker registration and automatic reload; existing controller may remain." },
  { name: "Pixi board", flags: "renderer=pixi", description: "Native WebGL board; original surrounding UI." },
  { name: "Pixi 1x", flags: "renderer=pixi&pixelRatio=1", description: "Same Pixi mode with a smaller framebuffer." },
  { name: "Simplified Pixi", flags: "renderer=pixi&pixelRatio=1&graphics=compatible&noBackground=1&noViewportSync=1&noServiceWorker=1&noGradients=1&noPatterns=1&noMotion=1&noSpeculation=1", description: "Combined lightweight playable mode; tray still uses SVG." },
  { name: "React shell only", flags: "noBoard=1&noTray=1&noHud=1&noBackground=1&noViewportSync=1&noServiceWorker=1&noSpeculation=1&noMotion=1&graphics=compatible", description: "React and store without board, HUD or tray artwork." },
] as const;

export function getDiagnosticMode(search: string): number | null {
  const value = new URLSearchParams(search).get("diagnostic");
  if (value === null || !/^\d+$/.test(value)) { return null; }
  const index = Number(value);
  return Number.isInteger(index) && index >= 0 && index < DIAGNOSTIC_MODES.length ? index : null;
}

export function diagnosticParameters(search: string): URLSearchParams {
  const explicit = new URLSearchParams(search);
  const mode = getDiagnosticMode(search);
  const parameters = new URLSearchParams(mode === null ? "" : DIAGNOSTIC_MODES[mode].flags);
  // Historical direct preset URLs remain available to engineers, without a cycler UI.
  if (mode !== null) { parameters.set("profile", "legacy"); }
  explicit.forEach((value, key) => parameters.set(key, value));
  return parameters;
}
