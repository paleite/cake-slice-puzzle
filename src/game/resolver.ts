import { GAME_CONFIG } from "./config";
import { getClearScore } from "./scoring";
import { isCompletePlate } from "./completion";
import { applyMergeCandidate, enumerateMergeCandidates, getMatchingComponentSlotIds, type MergeCandidate } from "./transfers";
import { getAdjacentSlotIds } from "./geometry";
import { CAKE_TYPES, type ClearEvent, type GameState, type ResolveResult, type SlotId } from "./types";

type Rank = readonly [clears: number, emptySlots: number, concentration: number];
type Path = Readonly<{ previous: Path | null; candidate: MergeCandidate }>;
// Minimize beats, slice hops, non-purifying hops, non-consolidating hops,
// and finally hops into the origin, in that order.
type PathCost = readonly [beats: number, hops: number, nonPurifying: number, nonConsolidating: number, inbound: number];
type SearchNode = Readonly<{ state: GameState; path: Path | null; bound: Rank; cost: PathCost; key: string }>;

function compareCosts(left: PathCost, right: PathCost): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || left[3] - right[3] || left[4] - right[4];
}

function extendCost(node: SearchNode, candidate: MergeCandidate, originSlotId: SlotId): PathCost {
  const [beats, hops, nonPurifying, nonConsolidating, inbound] = node.cost;
  let quantity = 0;
  let purifying = 0;
  let consolidating = 0;
  const targetIsPure = candidate.targetExistingCount + candidate.targetFreeCapacity === GAME_CONFIG.plateCapacity;
  for (const event of candidate.transfers) {
    const source = node.state.slots.find((slot) => slot.id === event.sourceSlotId)?.plate;
    const sourceMatching = source?.slices.filter((slice) => slice.cakeTypeId === event.cakeTypeId).length ?? 0;
    quantity += event.sliceCount;
    if (targetIsPure && sourceMatching !== source?.slices.length) purifying += event.sliceCount;
    if (sourceMatching < candidate.targetExistingCount) consolidating += event.sliceCount;
  }
  return [beats + 1, hops + quantity, nonPurifying + quantity - purifying,
    nonConsolidating + quantity - consolidating, inbound + (candidate.targetSlotId === originSlotId ? quantity : 0)];
}

function counts(state: GameState) {
  return state.slots.map((slot) => {
    const result = Array<number>(CAKE_TYPES.length).fill(0);
    for (const slice of slot.plate?.slices ?? []) result[CAKE_TYPES.indexOf(slice.cakeTypeId)]++;
    return result;
  });
}

type FlavorCounts = ReturnType<typeof counts>;

function sumSquares(values: readonly number[]): number {
  return values.reduce((sum, count) => sum + count * count, 0);
}

/** Slice ordering and plate IDs do not affect legal transfers or the objective.
 * Plate identities never move between slots; a removed plate cannot reappear.
 */
function boardKey(board: FlavorCounts): string {
  return board.map((slot) => slot.join("")).join("");
}

function rank(state: GameState, board: FlavorCounts): Rank {
  return [
    state.cakesCleared,
    state.slots.filter((slot) => slot.plate === null).length,
    board.reduce((total, slot) => total + sumSquares(slot), 0),
  ];
}

function compareRanks(left: Rank, right: Rank): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/** An admissible upper bound (never underestimates a reachable outcome).
 * A flavor's matching component can only shrink: a target must already
 * contain that flavor. Slices outside the origin component are immovable.
 * Assume every possible complete cake clears, then optimistically pack the
 * remaining slices and concentrate each remaining movable flavor in one group.
 */
function upperBound(state: GameState, board: FlavorCounts, originIndex: number, adjacency: readonly (readonly number[])[]): Rank {
  // The compact flavor-count matrix avoids repeated lookups and slice filtering
  // when computing the matching component for each bound.
  const fixedSlots = new Set<number>();
  let fixedSlices = 0;
  let movableRemainder = 0;
  let possibleClears = 0;
  let concentration = 0;
  for (let typeIndex = 0; typeIndex < CAKE_TYPES.length; typeIndex++) {
    const component = new Set<number>();
    if (board[originIndex]?.[typeIndex] > 0) {
      const pending = [originIndex];
      component.add(originIndex);
      for (let index = 0; index < pending.length; index++) {
        for (const neighbor of adjacency[pending[index]]) {
          if (board[neighbor][typeIndex] > 0 && !component.has(neighbor)) {
            pending.push(neighbor);
            component.add(neighbor);
          }
        }
      }
    }
    let movable = 0;
    for (const [index, slot] of board.entries()) {
      const count = slot[typeIndex];
      if (count === 0) continue;
      if (component.has(index)) {
        movable += count;
      } else {
        fixedSlots.add(index);
        fixedSlices += count;
        concentration += count * count;
      }
    }
    possibleClears += Math.floor(movable / GAME_CONFIG.plateCapacity);
    const remainder = movable % GAME_CONFIG.plateCapacity;
    movableRemainder += remainder;
    concentration += remainder * remainder;
  }
  return [
    state.cakesCleared + possibleClears,
    state.slots.length - Math.max(fixedSlots.size, Math.ceil((fixedSlices + movableRemainder) / GAME_CONFIG.plateCapacity)),
    concentration,
  ];
}

/** Completion is mandatory before another transfer. The clear score depends
 * only on the number cleared in this placement, not the chosen path.
 */
function clearCompletedPlates(initialState: GameState, initialCleared: number, steps?: ResolveResult["steps"]): GameState {
  let state = initialState;
  for (const slot of state.slots) {
    if (slot.plate === null || !isCompletePlate(slot.plate)) continue;
    const clearScore = getClearScore(state.cakesCleared - initialCleared);
    const event: ClearEvent = { type: "clear", slotId: slot.id, cakeTypeId: slot.plate.slices[0].cakeTypeId, score: clearScore };
    state = {
      ...state,
      slots: state.slots.map((current) => current.id === slot.id ? { ...current, plate: null } : current),
      score: state.score + clearScore,
      cakesCleared: state.cakesCleared + 1,
    };
    steps?.push({ state, events: [event] });
  }
  return state;
}

export type ResolutionPlan = Readonly<{
  candidates: readonly MergeCandidate[];
  visitedStates: number;
  expandedStates: number;
}>;

/** Exact search of all legal orthogonal batches, including partial ones.
 * Breadth-first layers minimize beats. Equal-depth arrivals at the same board
 * retain the cheapest path; later arrivals are dominated. No depth or time
 * cutoff. The board bound never prunes a potentially better equal-rank path.
 */
export function* searchResolution(initialState: GameState, originSlotId: SlotId): Generator<number, ResolutionPlan, void> {
  const root = clearCompletedPlates(initialState, initialState.cakesCleared);
  const rootCounts = counts(root);
  const originIndex = root.slots.findIndex((slot) => slot.id === originSlotId);
  const indexes = new Map(root.slots.map((slot, index) => [slot.id, index]));
  const adjacency = root.slots.map((slot) => getAdjacentSlotIds(slot.id).flatMap((id) => {
    const index = indexes.get(id);
    return index === undefined ? [] : [index];
  }));
  const rootKey = boardKey(rootCounts);
  const rootCost: PathCost = [0, 0, 0, 0, 0];
  const visited = new Map<string, PathCost>([[rootKey, rootCost]]);
  const rootNode: SearchNode = { state: root, path: null, bound: upperBound(root, rootCounts, originIndex, adjacency), cost: rootCost, key: rootKey };
  let best = rootNode;
  let bestRank = rank(root, rootCounts);
  let expandedStates = 0;
  let frontier: SearchNode[] = [rootNode];

  function canImproveFrom(node: SearchNode): boolean {
    const comparison = compareRanks(node.bound, bestRank);
    // Any continuation costs at least one additional beat. Equality of the
    // board bound alone is not enough to prune a cheaper equal-rank plan.
    return comparison > 0 || (comparison === 0 && node.cost[0] < best.cost[0]);
  }

  while (frontier.length > 0) {
    const nextFrontier: SearchNode[] = [];
    for (const node of frontier) {
      yield visited.size;
      if (visited.get(node.key) !== node.cost || !canImproveFrom(node)) continue;
      expandedStates++;
      for (const candidate of enumerateMergeCandidates(node.state, originSlotId)) {
        yield visited.size;
        const state = clearCompletedPlates(applyMergeCandidate(node.state, candidate), initialState.cakesCleared);
        const board = counts(state);
        const key = boardKey(board);
        const cost = extendCost(node, candidate, originSlotId);
        const previousCost = visited.get(key);
        if (previousCost !== undefined && compareCosts(previousCost, cost) <= 0) continue;
        visited.set(key, cost);
        const childRank = rank(state, board);
        const child: SearchNode = {
          state, path: { previous: node.path, candidate },
          bound: upperBound(state, board, originIndex, adjacency), cost, key,
        };
        const comparison = compareRanks(childRank, bestRank);
        if (comparison > 0 || (comparison === 0 && compareCosts(cost, best.cost) < 0)) {
          best = child;
          bestRank = childRank;
        }
        if (canImproveFrom(child)) nextFrontier.push(child);
        if (!canImproveFrom(node)) break;
      }
    }
    frontier = nextFrontier;
  }

  const candidates: MergeCandidate[] = [];
  for (let path = best.path; path !== null; path = path.previous) candidates.push(path.candidate);
  candidates.reverse();
  return { candidates, visitedStates: visited.size, expandedStates };
}

export function planResolution(initialState: GameState, originSlotId: SlotId): ResolutionPlan {
  const search = searchResolution(initialState, originSlotId);
  let result = search.next();
  while (!result.done) result = search.next();
  return result.value;
}

/** Replay a certified plan against the actual placement, not the speculative
 * snapshot. Plate IDs, score, tray and seed remain owned by the current game. */
export function replayResolution(initialState: GameState, originSlotId: SlotId, candidates: readonly MergeCandidate[]): ResolveResult {
  const steps: ResolveResult["steps"] = [];
  let state = clearCompletedPlates({ ...initialState, status: "resolving" }, initialState.cakesCleared, steps);
  for (const candidate of candidates) {
    // Recheck the origin scope against the current board, including replay of
    // plans received from a worker. The transfer boundary checks each hop.
    const component = new Set(getMatchingComponentSlotIds(state, originSlotId, candidate.cakeTypeId));
    if (!component.has(candidate.targetSlotId) || candidate.transfers.length === 0 ||
        candidate.transfers.some((event) => event.targetSlotId !== candidate.targetSlotId ||
          event.cakeTypeId !== candidate.cakeTypeId || !component.has(event.sourceSlotId))) {
      throw new RangeError("Illegal resolution batch");
    }
    state = applyMergeCandidate(state, candidate);
    steps.push({ state, events: candidate.transfers });
    state = clearCompletedPlates(state, initialState.cakesCleared, steps);
  }
  return { state: { ...state, status: "playing" }, events: steps.flatMap((step) => step.events), steps };
}

export function resolveBoard(initialState: GameState, resolutionOriginSlotId: SlotId): ResolveResult {
  return replayResolution(initialState, resolutionOriginSlotId, planResolution(initialState, resolutionOriginSlotId).candidates);
}
