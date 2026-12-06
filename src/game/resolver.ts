import { isCompletePlate } from "./completion";
import { GAME_CONFIG } from "./config";
import { applyPackedCandidate, type BoardGeometry, decodeCandidate, encodeBoard, enumeratePackedCandidates, matchingMasks, type PackedBoard, type PackedCandidate,packedKey, plateInfo } from "./resolution-board";
import { getClearScore } from "./scoring";
import { applyMergeCandidate, getMatchingComponentSlotIds, type MergeCandidate } from "./transfers";
import type { ClearEvent, GameState, ResolveResult, SlotId } from "./types";

type Rank = readonly [clears: number, emptySlots: number, concentration: number];
type Path = Readonly<{ previous: Path | null; candidate: PackedCandidate }>;
// Minimize beats, slice hops, hops into mixed plates, hops from larger to
// smaller groups, and finally hops into the origin, in that order.
type PathCost = readonly [beats: number, hops: number, mixedDestination: number, largerToSmaller: number, inbound: number];
type SearchNode = Readonly<{
  board: PackedBoard;
  clears: number;
  masks: readonly number[];
  path: Path | null;
  bound: Rank;
  cost: PathCost;
  key: string;
}>;

function compareCosts(left: PathCost, right: PathCost): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || left[3] - right[3] || left[4] - right[4];
}

function extendCost(node: SearchNode, candidate: PackedCandidate, origin: number): PathCost {
  const [beats, hops, mixedDestination, largerToSmaller, inbound] = node.cost;
  let uphill = 0;
  for (const [source, quantity] of candidate.transfers) {
    if (plateInfo(node.board[source]).counts[candidate.flavor] > candidate.existing) { uphill += quantity; }
  }
  const quantity = candidate.total;
  return [beats + 1, hops + quantity, mixedDestination + (candidate.pure ? 0 : quantity),
    largerToSmaller + uphill, inbound + (candidate.target === origin ? quantity : 0)];
}

function rank(board: PackedBoard, clears: number, geometry: BoardGeometry): Rank {
  let empty = geometry.slotCount - board.length;
  let concentration = 0;
  for (const encoded of board) {
    if (encoded === 0) { empty++; }
    else { concentration += plateInfo(encoded).squares; }
  }
  return [clears, empty, concentration];
}

function compareRanks(left: Rank, right: Rank): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/** Admissible lexicographic upper bound. Matching components can only
 * shrink. Outside-component counts are fixed; optimistically clear and
 * perfectly pack every movable flavor, ignoring relay/capacity conflicts.
 * A singleton component cannot transfer, so its counts are also fixed.
 */
function upperBound(board: PackedBoard, clears: number, geometry: BoardGeometry, masks: readonly number[]): Rank {
  let fixedSlots = 0;
  let fixedSlices = 0;
  let concentration = 0;
  const movable = Array<number>(masks.length).fill(0);
  for (let index = 0; index < board.length; index++) {
    if (board[index] === 0) { continue; }
    const counts = plateInfo(board[index]).counts;
    const bit = 1 << index;
    let fixed = false;
    for (let flavor = 0; flavor < counts.length; flavor++) {
      const count = counts[flavor];
      if (count === 0) { continue; }
      const mask = masks[flavor];
      if ((mask & bit) !== 0 && (mask & (mask - 1)) !== 0) {
        movable[flavor] += count;
      } else {
        fixed = true;
        fixedSlices += count;
        concentration += count * count;
      }
    }
    if (fixed) { fixedSlots++; }
  }
  let possibleClears = 0;
  let movableRemainder = 0;
  for (const count of movable) {
    possibleClears += Math.floor(count / GAME_CONFIG.plateCapacity);
    const remainder = count % GAME_CONFIG.plateCapacity;
    movableRemainder += remainder;
    concentration += remainder * remainder;
  }
  return [clears + possibleClears,
    geometry.slotCount - Math.max(fixedSlots, Math.ceil((fixedSlices + movableRemainder) / GAME_CONFIG.plateCapacity)),
    concentration];
}

/** Completion is mandatory before another transfer. The clear score depends
 * only on the number cleared in this placement, not the chosen path.
 */
function clearCompletedPlates(initialState: GameState, initialCleared: number, steps?: ResolveResult["steps"]): GameState {
  let state = initialState;
  for (const slot of state.slots) {
    if (slot.plate === null || !isCompletePlate(slot.plate)) { continue; }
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
  const { board, geometry } = encodeBoard(root, originSlotId);
  const rootKey = packedKey(board);
  const rootCost: PathCost = [0, 0, 0, 0, 0];
  const visited = new Map<string, PathCost>([[rootKey, rootCost]]);
  const masks = matchingMasks(board, geometry);
  const rootNode: SearchNode = { board, clears: root.cakesCleared, masks, path: null,
    bound: upperBound(board, root.cakesCleared, geometry, masks), cost: rootCost, key: rootKey };
  let best = rootNode;
  let bestRank = rank(board, root.cakesCleared, geometry);
  let expandedStates = 0;
  let frontier: SearchNode[] = [rootNode];

  function canImproveFrom(node: SearchNode): boolean {
    const comparison = compareRanks(node.bound, bestRank);
    return comparison > 0 || (comparison === 0 && node.cost[0] < best.cost[0]);
  }

  while (frontier.length > 0) {
    const nextFrontier: SearchNode[] = [];
    for (const node of frontier) {
      yield visited.size;
      if (visited.get(node.key) !== node.cost || !canImproveFrom(node)) { continue; }
      expandedStates++;
      for (const candidate of enumeratePackedCandidates(node.board, geometry, node.masks)) {
        yield visited.size;
        const nextBoard = applyPackedCandidate(node.board, candidate);
        const key = packedKey(nextBoard);
        const previousCost = visited.get(key);
        if (previousCost !== undefined && previousCost[0] < node.cost[0] + 1) { continue; }
        const cost = extendCost(node, candidate, geometry.origin);
        if (previousCost !== undefined && compareCosts(previousCost, cost) <= 0) { continue; }
        visited.set(key, cost);
        const clears = node.clears + Number(candidate.completesCake);
        const childRank = rank(nextBoard, clears, geometry);
        const childMasks = matchingMasks(nextBoard, geometry);
        const child: SearchNode = {
          board: nextBoard, clears, masks: childMasks, path: { previous: node.path, candidate },
          bound: upperBound(nextBoard, clears, geometry, childMasks), cost, key,
        };
        const comparison = compareRanks(childRank, bestRank);
        if (comparison > 0 || (comparison === 0 && compareCosts(cost, best.cost) < 0)) {
          best = child;
          bestRank = childRank;
        }
        if (canImproveFrom(child)) { nextFrontier.push(child); }
        if (!canImproveFrom(node)) { break; }
      }
    }
    frontier = nextFrontier;
  }

  const candidates: MergeCandidate[] = [];
  for (let path = best.path; path !== null; path = path.previous) { candidates.push(decodeCandidate(path.candidate, geometry)); }
  candidates.reverse();
  return { candidates, visitedStates: visited.size, expandedStates };
}

export function planResolution(initialState: GameState, originSlotId: SlotId): ResolutionPlan {
  const search = searchResolution(initialState, originSlotId);
  let result = search.next();
  while (!result.done) { result = search.next(); }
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
