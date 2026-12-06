import { useEffect } from "react";

import { recordCount } from "../lib/performance-recorder";

/** Count committed component updates, not speculative React render attempts.
 * No external writes during render and no state update or profiler build. */
export function useCommitCount(component: string): void {
  useEffect(() => { recordCount("react.commit." + component); });
}
