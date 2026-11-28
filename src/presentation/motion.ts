import { diagnostics } from "../lib/diagnostics";

export function prefersReducedMotion(): boolean {
  return diagnostics.noMotion || (typeof window !== "undefined"
    && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
}
