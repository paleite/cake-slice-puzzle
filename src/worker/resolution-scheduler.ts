import { resolvePlacement } from "../game/placement";
import { prioritizePlacements, resolutionKey, type ResolutionRequest } from "../game/resolution-request";
import { type ResolutionPlan,searchResolution } from "../game/resolver";
import { type GeneratedTray,searchSurvivableTray, SURVIVAL_POLICY } from "../game/survivable-generator";
import type { MergeCandidate } from "../game/transfers";
import type { GameState } from "../game/types";

export type CachedPlan = readonly MergeCandidate[];
export type ResolverCommand =
  | { type: "schedule"; game: GameState; selectedPlateId: string | null }
  | { type: "resolve"; id: number; request: ResolutionRequest }
  | { type: "cancel" };
export type SearchMetrics = {
  planIterations: number; refillIterations: number; planCacheHits: number;
  planElapsedMs: number; refillElapsedMs: number;
  completedSearches: number; visitedStates: number; expandedStates: number; peakVisitedStates: number;
};
export type ResolverMetrics = {
  type: "metrics"; recordingId: number; requestId: number | null;
  slices: number; executionMs: number; maxSliceMs: number;
  search: SearchMetrics; cache: ResolutionScheduler["stats"]; complete: boolean;
};
export type ResolverReply = { type: "resolved"; id: number; candidates: CachedPlan; refill?: GeneratedTray };

type Checkpoint = { search: Generator<number, ResolutionPlan, void>; visited: number };
type ScheduledRequest = { key: string; request: ResolutionRequest };
type RefillCheckpoint = { key: string; candidates: CachedPlan; search: Generator<number, GeneratedTray | null, void> };

function refillKey(request: ResolutionRequest): string {
  return resolutionKey(request) + ':' + request.startState.randomSeed + ':' + request.startState.cakesCleared
    + ':' + (request.startState.bombCharges ?? 0)
    + ':' + SURVIVAL_POLICY.maximumCandidates + ':' + SURVIVAL_POLICY.maximumWork;
}

function* searchRefill(request: ResolutionRequest, candidates: CachedPlan): Generator<number, GeneratedTray | null, void> {
  const { state } = resolvePlacement(request.startState, request.targetSlotId, candidates);
  if (state.status !== 'playing') { return null; }
  return (yield* searchSurvivableTray(state)).generated;
}

type CacheEntry = { candidates: CachedPlan; weight: number };

const DEFAULT_LIMITS = {
  completedPlans: 120,
  completedWeight: 4096,
  suspendedSearches: 3,
  suspendedStates: 20_000,
};

export type SchedulerLimits = typeof DEFAULT_LIMITS;

/** The scheduler owns speculation, not the rules. A suspended search retains
 * its exact frontier and deduplication set; an evicted search starts over.
 * The active search is never truncated by a cache limit. */
export class ResolutionScheduler {
  private readonly completed = new Map<string, CacheEntry>();
  private readonly checkpoints = new Map<string, Checkpoint>();
  private completedWeight = 0;
  private readonly refills = new Map<string, GeneratedTray | null>();
  private refillCheckpoint: RefillCheckpoint | null = null;
  private refillSearches = 0;
  private refillCacheHits = 0;
  private speculative: ScheduledRequest[] = [];
  private finishedSpeculation = new Set<string>();
  private urgent: ({ id: number } & ScheduledRequest) | null = null;
  private activeKey: string | null = null;
  private metrics: SearchMetrics | null = null;

  setMetricsEnabled(enabled: boolean): void {
    this.metrics = enabled ? { planIterations: 0, refillIterations: 0, planCacheHits: 0, planElapsedMs: 0, refillElapsedMs: 0, completedSearches: 0, visitedStates: 0, expandedStates: 0, peakVisitedStates: 0 } : null;
  }
  takeMetrics(): SearchMetrics | null {
    const result = this.metrics;
    if (result !== null) { this.setMetricsEnabled(true); }
    return result;
  }

  constructor(
    private readonly reply: (message: ResolverReply) => void,
    private readonly limits: SchedulerLimits = DEFAULT_LIMITS,
    private readonly createSearch = searchResolution,
  ) {}

  dispatch(command: ResolverCommand): void {
    switch (command.type) {
      case "schedule":
        this.speculative = prioritizePlacements(command.game, command.selectedPlateId).map((request) => ({ key: resolutionKey(request), request }));
        this.finishedSpeculation = new Set();
        break;
      case "resolve":
        this.urgent = { id: command.id, key: resolutionKey(command.request), request: command.request };
        // The actual move supersedes speculative work on this board. The
        // next committed board will supply a new schedule.
        this.speculative = [];
        this.finishedSpeculation.clear();
        break;
      case "cancel":
        this.urgent = null;
        this.speculative = [];
        this.finishedSpeculation.clear();
        break;
    }
    this.activeKey = this.nextKey();
    const next = this.nextRequest();
    if (this.refillCheckpoint !== null && (next === undefined || next.request.startState.tray.length !== 0 || refillKey(next.request) !== this.refillCheckpoint.key)) {
      this.refillCheckpoint.search.return(null);
      this.refillCheckpoint = null;
    }
    this.trimCheckpoints();
  }

  private nextRequest(): ScheduledRequest | undefined {
    if (this.urgent !== null) { return this.urgent; }
    return this.speculative.find(({ key }) => !this.finishedSpeculation.has(key));
  }

  private nextKey(): string | null {
    return this.nextRequest()?.key ?? null;
  }

  private readCache(key: string): CachedPlan | undefined {
    const entry = this.completed.get(key);
    if (entry === undefined) { return undefined; }
    this.completed.delete(key);
    this.completed.set(key, entry);
    return entry.candidates;
  }

  private writeCache(key: string, candidates: CachedPlan): void {
    const weight = 1 + candidates.reduce((sum, candidate) => sum + 1 + candidate.transfers.length, 0);
    const existing = this.completed.get(key);
    if (existing !== undefined) {
      this.completedWeight -= existing.weight;
      this.completed.delete(key);
    }
    if (weight > this.limits.completedWeight || this.limits.completedPlans === 0) { return; }
    this.completed.set(key, { candidates, weight });
    this.completedWeight += weight;
    for (const [oldKey, entry] of this.completed) {
      if (this.completed.size <= this.limits.completedPlans && this.completedWeight <= this.limits.completedWeight) { break; }
      this.completed.delete(oldKey);
      this.completedWeight -= entry.weight;
    }
  }

  private trimCheckpoints(): void {
    const suspended = [...this.checkpoints].filter(([key]) => key !== this.activeKey);
    let count = suspended.length;
    let states = suspended.reduce((sum, [, checkpoint]) => sum + checkpoint.visited, 0);
    for (const [key, checkpoint] of suspended) {
      if (count <= this.limits.suspendedSearches && states <= this.limits.suspendedStates) { break; }
      checkpoint.search.return({ candidates: [], visitedStates: 0, expandedStates: 0 });
      this.checkpoints.delete(key);
      count--;
      states -= checkpoint.visited;
    }
  }

  private finish(key: string, candidates: CachedPlan, refill: GeneratedTray | null = null): void {
    const urgent = this.urgent;
    if (urgent !== null && urgent.key === key) {
      this.urgent = null;
      this.reply({ type: "resolved", id: urgent.id, candidates, ...(refill === null ? {} : { refill }) });
    } else {
      // Only a finite speculative schedule needs a completion marker.
      this.finishedSpeculation.add(key);
    }
  }

  private completePlan(scheduled: ScheduledRequest, candidates: CachedPlan): void {
    if (scheduled.request.startState.tray.length !== 0) {
      this.finish(scheduled.key, candidates);
      return;
    }
    const key = refillKey(scheduled.request);
    const cached = this.refills.get(key);
    if (cached !== undefined) {
      this.refillCacheHits++;
      this.refills.delete(key);
      this.refills.set(key, cached);
      this.finish(scheduled.key, candidates, cached);
      return;
    }
    this.refillSearches++;
    this.refillCheckpoint = { key, candidates, search: searchRefill(scheduled.request, candidates) };
  }

  /** Run a cooperative quantum. The work limit controls scheduling only;
   * repeatedly advancing an actual request always reaches its exact result. */
  runSlice(maxIterations: number, shouldYield: () => boolean = () => false): boolean {
    let iterations = 0;
    const metrics = this.metrics;
    let timedPhase: "planElapsedMs" | "refillElapsedMs" | null = null;
    let phaseStarted = 0;
    function timePhase(next: typeof timedPhase): void {
      if (metrics === null || timedPhase === next) { return; }
      const at = performance.now();
      if (timedPhase !== null) { metrics[timedPhase] += at - phaseStarted; }
      timedPhase = next;
      phaseStarted = at;
    }
    try {
      while (iterations < maxIterations && !shouldYield()) {
        const scheduled = this.nextRequest();
        if (scheduled === undefined) {
          this.activeKey = null;
          this.trimCheckpoints();
          return false;
        }
        const { key, request } = scheduled;
        this.activeKey = key;
        if (this.refillCheckpoint !== null) {
          timePhase("refillElapsedMs");
          const checkpoint = this.refillCheckpoint;
          const result = checkpoint.search.next();
          iterations++;
          if (this.metrics !== null) { this.metrics.refillIterations++; }
          if (result.done) {
            this.refillCheckpoint = null;
            const capacity = Math.min(20, this.limits.completedPlans);
            if (capacity > 0) {
              this.refills.set(checkpoint.key, result.value);
              for (const oldKey of this.refills.keys()) {
                if (this.refills.size <= capacity) { break; }
                this.refills.delete(oldKey);
              }
            }
            this.finish(key, checkpoint.candidates, result.value);
          }
          continue;
        }
        timePhase("planElapsedMs");
        const cached = this.readCache(key);
        if (cached !== undefined) {
          if (this.metrics !== null) { this.metrics.planCacheHits++; }
          this.completePlan(scheduled, cached);
          iterations++;
          continue;
        }
        let checkpoint = this.checkpoints.get(key);
        checkpoint ??= { search: this.createSearch(request.startState, request.targetSlotId), visited: 0 };
        // Map insertion order is the LRU order for suspended searches.
        this.checkpoints.delete(key);
        this.checkpoints.set(key, checkpoint);
        do {
          const result = checkpoint.search.next();
          iterations++;
          if (this.metrics !== null) {
            this.metrics.planIterations++;
            const visited = result.done ? result.value.visitedStates : result.value;
            this.metrics.peakVisitedStates = Math.max(this.metrics.peakVisitedStates, visited);
            if (result.done) {
              this.metrics.completedSearches++;
              this.metrics.visitedStates += result.value.visitedStates;
              this.metrics.expandedStates += result.value.expandedStates;
            }
          }
          if (result.done) {
            this.checkpoints.delete(key);
            this.writeCache(key, result.value.candidates);
            this.completePlan(scheduled, result.value.candidates);
            break;
          }
          checkpoint.visited = result.value;
        } while (iterations < maxIterations && !shouldYield());
      }
      this.activeKey = this.nextKey();
      this.trimCheckpoints();
      return this.activeKey !== null;
    } finally { timePhase(null); }
  }

  get stats() {
    const suspended = [...this.checkpoints].filter(([key]) => key !== this.activeKey);
    return {
      finishedSpeculation: this.finishedSpeculation.size,
      completedPlans: this.completed.size,
      completedWeight: this.completedWeight,
      completedRefills: this.refills.size,
      refillSearches: this.refillSearches,
      refillCacheHits: this.refillCacheHits,
      suspendedSearches: suspended.length,
      suspendedStates: suspended.reduce((sum, [, checkpoint]) => sum + checkpoint.visited, 0),
    };
  }
}
