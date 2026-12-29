import { diagnostics } from "../lib/diagnostics";
import { prefersReducedMotion } from "./motion";

export type EffectDensity = "full" | "compact" | "off";

export type EffectBudget = Readonly<{
  crumbs: number;
  sparkles: number;
  rings: number;
  comboSparkles: number;
}>;

const BUDGETS: Readonly<Record<EffectDensity, EffectBudget>> = {
  full: { crumbs: 10, sparkles: 6, rings: 2, comboSparkles: 12 },
  compact: { crumbs: 4, sparkles: 3, rings: 1, comboSparkles: 6 },
  off: { crumbs: 0, sparkles: 0, rings: 0, comboSparkles: 0 },
};

/** One budget shared by Pixi particles and DOM bomb feedback. */
export function getEffectDensity(): EffectDensity {
  if (prefersReducedMotion() || diagnostics.noBoard || diagnostics.minimal) { return "off"; }
  if (diagnostics.graphics === "compatible") { return "compact"; }
  if (typeof window !== "undefined") {
    const narrow = typeof window.matchMedia === "function"
      && window.matchMedia("(max-width: 600px)").matches;
    const cores = typeof navigator === "undefined" ? undefined : navigator.hardwareConcurrency;
    if (narrow || (typeof cores === "number" && cores <= 4)) { return "compact"; }
  }
  return "full";
}

export function getEffectBudget(density: EffectDensity): EffectBudget {
  return BUDGETS[density];
}
