import { diagnostics } from "../lib/diagnostics";

export function prefersReducedMotion(): boolean {
  return diagnostics.noMotion || (typeof window !== "undefined"
    && (window as Partial<Window>).matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
}
