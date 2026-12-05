/** Local, bounded session telemetry. No storage, network, polling or React state. */
export type WorkPhase = "idle" | "resolving" | "presenting" | "queued" | "hidden";
type MetricPhase = WorkPhase | "worker";
type Detail = string | number | boolean | null;
type Fields = Readonly<Record<string, Detail>>;
type Duration = { count: number; totalMs: number; maxMs: number; over16Ms: number; over50Ms: number };
type Gauge = { samples: number; last: number; max: number };
type Bucket = { counts: Map<string, number>; durations: Map<string, Duration>; gauges: Map<string, Gauge> };
type Breadcrumb = { ms: number; phase: WorkPhase; event: string; detail: Fields };
type Session = {
  id: number; started: number; phaseStarted: number; phase: WorkPhase; context: Fields;
  phaseMs: Record<WorkPhase, number>; buckets: Map<MetricPhase, Bucket>;
  breadcrumbs: Breadcrumb[]; breadcrumbCursor: number; droppedBreadcrumbs: number; droppedMetrics: number;
};
export const RECORDING_LIMITS = { breadcrumbs: 240, metricNamesPerKindPerPhase: 96, detailFields: 16, stringLength: 240 } as const;
let session: Session | null = null;
let nextId = 0;
const now = () => performance.now();
const round = (value: number) => Math.round(value * 1000) / 1000;
const phases = ["idle", "resolving", "presenting", "queued", "hidden"] as const;

function boundedFields(fields: Fields): Fields {
  return Object.fromEntries(Object.entries(fields).slice(0, RECORDING_LIMITS.detailFields).map(([key, value]) => [
    key.slice(0, 64), typeof value === "string" ? value.slice(0, RECORDING_LIMITS.stringLength) : value,
  ]));
}
export function recordingId(): number | null { return session?.id ?? null; }

export function startRecording(context: Fields, phase: WorkPhase): number {
  if (session !== null) { return session.id; }
  const started = now();
  session = {
    id: ++nextId, started, phaseStarted: started, phase, context: boundedFields(context),
    phaseMs: { idle: 0, resolving: 0, presenting: 0, queued: 0, hidden: 0 },
    buckets: new Map(), breadcrumbs: [], breadcrumbCursor: 0, droppedBreadcrumbs: 0, droppedMetrics: 0,
  };
  return session.id;
}

export function recordPhase(phase: WorkPhase): void {
  if (session === null || session.phase === phase) { return; }
  const at = now();
  session.phaseMs[session.phase] += at - session.phaseStarted;
  session.phase = phase;
  session.phaseStarted = at;
  recordBreadcrumb("phase", { phase });
}

function bucket(owner: Session, phase: MetricPhase): Bucket {
  let value = owner.buckets.get(phase);
  if (value === undefined) {
    value = { counts: new Map(), durations: new Map(), gauges: new Map() };
    owner.buckets.set(phase, value);
  }
  return value;
}
function canAdd<T>(owner: Session, map: Map<string, T>, name: string): boolean {
  if (map.has(name) || map.size < RECORDING_LIMITS.metricNamesPerKindPerPhase) { return true; }
  owner.droppedMetrics++;
  return false;
}
export function recordCount(name: string, amount = 1, id = recordingId(), phase?: MetricPhase): void {
  const owner = session;
  if (owner === null || owner.id !== id || !Number.isFinite(amount)) { return; }
  const map = bucket(owner, phase ?? owner.phase).counts;
  if (canAdd(owner, map, name)) { map.set(name, (map.get(name) ?? 0) + amount); }
}
export function recordDuration(name: string, elapsedMs: number, id = recordingId(), phase?: MetricPhase): void {
  const owner = session;
  if (owner === null || owner.id !== id || !Number.isFinite(elapsedMs) || elapsedMs < 0) { return; }
  const map = bucket(owner, phase ?? owner.phase).durations;
  let metric = map.get(name);
  if (metric === undefined) {
    if (!canAdd(owner, map, name)) { return; }
    metric = { count: 0, totalMs: 0, maxMs: 0, over16Ms: 0, over50Ms: 0 };
    map.set(name, metric);
  }
  metric.count++;
  metric.totalMs += elapsedMs;
  metric.maxMs = Math.max(metric.maxMs, elapsedMs);
  metric.over16Ms += Number(elapsedMs > 16.7);
  metric.over50Ms += Number(elapsedMs >= 50);
}
export function recordGauge(name: string, value: number, id = recordingId(), phase?: MetricPhase): void {
  const owner = session;
  if (owner === null || owner.id !== id || !Number.isFinite(value)) { return; }
  const map = bucket(owner, phase ?? owner.phase).gauges;
  const previous = map.get(name);
  if (previous !== undefined) {
    previous.samples++;
    previous.last = value;
    previous.max = Math.max(previous.max, value);
  } else if (canAdd(owner, map, name)) { map.set(name, { samples: 1, last: value, max: value }); }
}
export function recordBreadcrumb(event: string, detail: Fields = {}): void {
  const owner = session;
  if (owner === null) { return; }
  const item = { ms: round(now() - owner.started), phase: owner.phase, event: event.slice(0, 64), detail: boundedFields(detail) };
  if (owner.breadcrumbs.length < RECORDING_LIMITS.breadcrumbs) { owner.breadcrumbs.push(item); }
  else {
    owner.breadcrumbs[owner.breadcrumbCursor] = item;
    owner.breadcrumbCursor = (owner.breadcrumbCursor + 1) % RECORDING_LIMITS.breadcrumbs;
    owner.droppedBreadcrumbs++;
  }
}

type Span = Readonly<{ id: number; phase: WorkPhase; started: number }>;
export function beginMeasure(): Span | null {
  return session === null ? null : { id: session.id, phase: session.phase, started: now() };
}
export function endMeasure(name: string, span: Span | null): void {
  if (span === null || session?.id !== span.id) { return; }
  const elapsed = now() - span.started;
  recordDuration(name, elapsed, span.id, span.phase);
  if (elapsed >= 50) { recordBreadcrumb("slow", { name, elapsedMs: round(elapsed), startedPhase: span.phase }); }
}
export function measure<T>(name: string, operation: () => T): T {
  const span = beginMeasure();
  try { return operation(); }
  finally { endMeasure(name, span); }
}

/** Times are inclusive wall-clock observations, not additive CPU totals. */
export function stopRecording(): string | null {
  const owner = session;
  if (owner === null) { return null; }
  const ended = now();
  owner.phaseMs[owner.phase] += ended - owner.phaseStarted;
  session = null; // Stop before export so serialization/clipboard are excluded.
  const metrics = Object.fromEntries([...owner.buckets].map(([phase, value]) => [phase, {
    counts: Object.fromEntries([...value.counts].map(([name, count]) => [name, round(count)])),
    durations: Object.fromEntries([...value.durations].map(([name, d]) => [name, { ...d, totalMs: round(d.totalMs), maxMs: round(d.maxMs), meanMs: round(d.totalMs / d.count) }])),
    gauges: Object.fromEntries([...value.gauges].map(([name, gauge]) => [name, { ...gauge, last: round(gauge.last), max: round(gauge.max) }])),
  }]));
  const breadcrumbs = owner.breadcrumbs.slice(owner.breadcrumbCursor).concat(owner.breadcrumbs.slice(0, owner.breadcrumbCursor));
  return JSON.stringify({
    schemaVersion: 2, context: owner.context, elapsedMs: round(ended - owner.started),
    phaseMs: Object.fromEntries(phases.map(phase => [phase, round(owner.phaseMs[phase])])),
    metrics, breadcrumbs, droppedBreadcrumbs: owner.droppedBreadcrumbs, droppedMetrics: owner.droppedMetrics,
    limits: RECORDING_LIMITS,
    interpretation: "Inclusive elapsed timings, not CPU/GPU energy. Worker batches are separate and may omit work before enable/after stop or before termination. Commit counts are not render-attempt counts; ordinary production React does not expose Profiler timings. Missing metrics mean not observed, not necessarily zero.",
  });
}
