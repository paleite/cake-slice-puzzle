import { afterEach, describe, expect, it, vi } from "vitest";

import { beginMeasure, endMeasure, measure, recordBreadcrumb, recordCount, recordDuration, recordGauge, RECORDING_LIMITS, recordingId, recordPhase, startRecording, stopRecording } from "./performance-recorder";

type Report = {
  elapsedMs: number;
  phaseMs: Record<string, number>;
  metrics: Record<string, { counts: Record<string, number>; durations: Record<string, { count: number; totalMs: number; maxMs: number; over16Ms: number; over50Ms: number }>; gauges: Record<string, { last: number; max: number }> }>;
  breadcrumbs: { event: string; detail: Record<string, unknown> }[];
  droppedBreadcrumbs: number;
  droppedMetrics: number;
};
function report(): Report {
  const serialized = stopRecording();
  if (serialized === null) { throw new Error("Missing recording"); }
  return JSON.parse(serialized) as Report;
}
afterEach(() => { stopRecording(); vi.restoreAllMocks(); });

describe("bounded performance session", () => {
  it("is inactive by default and isolates recording generations", () => {
    recordCount("outside");
    expect(recordingId()).toBeNull();
    expect(stopRecording()).toBeNull();
    const first = startRecording({}, "idle");
    const span = beginMeasure();
    recordCount("first");
    report();
    const second = startRecording({}, "idle");
    expect(second).not.toBe(first);
    recordCount("lateWorker", 100, first, "worker");
    endMeasure("oldSpan", span);
    recordCount("second");
    expect(report().metrics.idle.counts).toEqual({ second: 1 });
  });
  it("accounts for phases and inclusive durations, peaks and slow samples", () => {
    let time = 0;
    vi.spyOn(performance, "now").mockImplementation(() => time);
    startRecording({}, "idle");
    time = 100;
    recordPhase("resolving");
    const span = beginMeasure();
    time = 160;
    endMeasure("resolve", span);
    recordDuration("resolve", 20);
    recordGauge("queue", 3);
    recordGauge("queue", 1);
    time = 200;
    recordPhase("presenting");
    time = 500;
    recordPhase("hidden");
    time = 800;
    const result = report();
    expect(result.elapsedMs).toBe(800);
    expect(result.phaseMs).toEqual({ idle: 100, resolving: 100, presenting: 300, queued: 0, hidden: 300 });
    expect(result.metrics.resolving.durations.resolve).toMatchObject({ count: 2, totalMs: 80, maxMs: 60, over16Ms: 2, over50Ms: 1 });
    expect(result.metrics.resolving.gauges.queue).toMatchObject({ last: 1, max: 3 });
  });
  it("caps cardinality and keeps the most recent breadcrumbs in order", () => {
    startRecording({}, "idle");
    for (let index = 0; index < RECORDING_LIMITS.breadcrumbs + 5; index++) { recordBreadcrumb("action", { index, text: "x".repeat(1000) }); }
    for (let index = 0; index < RECORDING_LIMITS.metricNamesPerKindPerPhase + 3; index++) { recordCount("metric." + index); }
    const result = report();
    expect(result.breadcrumbs).toHaveLength(RECORDING_LIMITS.breadcrumbs);
    expect(result.breadcrumbs[0].detail.index).toBe(5);
    expect(result.breadcrumbs.at(-1)?.detail.index).toBe(RECORDING_LIMITS.breadcrumbs + 4);
    expect(result.breadcrumbs[0].detail.text).toBe("x".repeat(RECORDING_LIMITS.stringLength));
    expect(result.droppedBreadcrumbs).toBe(5);
    expect(result.droppedMetrics).toBe(3);
  });
  it("measures operations without changing return or throw semantics", () => {
    expect(measure("inactive", () => 42)).toBe(42);
    startRecording({}, "idle");
    expect(measure("ok", () => 42)).toBe(42);
    expect(() => measure("error", () => { throw Error("expected"); })).toThrow("expected");
    expect(report().metrics.idle.durations.error.count).toBe(1);
  });
});
