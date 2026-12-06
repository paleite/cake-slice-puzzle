import { useState } from "react";

import { beginGamePerformance, copyPerformanceReport, finishGamePerformance, lastPerformanceReport, releasePerformanceReport } from "../lib/game-performance";
import { recordingId } from "../lib/performance-recorder";

export function PerformanceTracking() {
  const [tracking, setTracking] = useState(() => recordingId() !== null);
  const [copyFailed, setCopyFailed] = useState(() => lastPerformanceReport() !== null);
  const [copying, setCopying] = useState(false);

  function copy(report: string): void {
    setCopying(true);
    void copyPerformanceReport(report).then(() => {
      releasePerformanceReport(report);
      setCopyFailed(false);
      return undefined;
    }, () => {
      setCopyFailed(true);
      console.warn("[cake:performance] Clipboard denied; reopen settings and retry copying the retained report.");
      return undefined;
    }).finally(() => setCopying(false));
  }
  function toggle(): void {
    if (copying) { return; }
    if (copyFailed) {
      const report = lastPerformanceReport();
      if (report !== null) { copy(report); return; }
      setCopyFailed(false);
    }
    if (tracking) {
      const report = finishGamePerformance();
      setTracking(false);
      if (report !== null) { copy(report); }
    } else {
      beginGamePerformance();
      setTracking(true);
    }
  }
  return <button type="button" role="switch" aria-checked={tracking} disabled={copying} onClick={toggle}
    className="performance-tracking" title="Enable, play normally, then disable to copy the report">
    {copyFailed ? "Retry copying performance report" : "Performance tracking"}
    <span className="performance-tracking__switch" aria-hidden="true" />
  </button>;
}
