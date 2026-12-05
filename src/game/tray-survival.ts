import { preparePlacement, resolvePlacement } from "./placement";
import { matchingCounts, resolutionKey } from "./resolution-request";
import { searchResolution } from "./resolver";
import { CAKE_TYPES, type GameState, type Plate, type SlotId } from "./types";

export const DEFAULT_SURVIVAL_WORK = 30_000;
export type Placement = Readonly<{ plateId: string; targetSlotId: SlotId }>;
export type TraySurvivalResult =
  | { status: "solvable"; witness: readonly Placement[]; work: number }
  | { status: "unsolvable"; work: number }
  | { status: "budget-exhausted"; work: number };

type Outcome =
  | { status: "solvable"; witness: readonly Placement[] }
  | { status: "unsolvable" }
  | { status: "budget-exhausted" };

function plateKey(plate: Plate | null): string {
  return CAKE_TYPES.map((flavor) => plate?.slices.filter((slice) => slice.cakeTypeId === flavor).length ?? 0).join("");
}

/** Plate IDs and tray ordering cannot affect the existence of a legal path. */
function stateKey(game: GameState): string {
  return game.slots.map((slot) => plateKey(slot.plate)).join("|") + ":" + game.tray.map(plateKey).sort().join("|");
}

function options(game: GameState) {
  const unique = new Map<string, { placement: Placement; placed: GameState; priority: number }>();
  for (const plate of game.tray) {
    for (const slot of game.slots) {
      if (slot.plate !== null) { continue; }
      const placed = preparePlacement(game, plate.id, slot.id);
      if (placed === null) { continue; }
      const request = { startState: placed, targetSlotId: slot.id };
      const key = resolutionKey(request);
      if (unique.has(key)) { continue; }
      const { possibleClears, immediate, matchingTypes, matching } = matchingCounts(request);
      unique.set(key, {
        placement: { plateId: plate.id, targetSlotId: slot.id }, placed,
        priority: possibleClears * 1000 + immediate * 100 + matchingTypes * 15 + matching,
      });
    }
  }
  return [...unique.values()].sort((left, right) => right.priority - left.priority);
}

/** Existential search over actual resolver outcomes, not arbitrary transfers.
 * Work is charged for each yielded resolver iteration, independent of worker
 * scheduling or caches. Only exhaustive failures are memoized. */
export function* searchTraySurvival(game: GameState, maximumWork = DEFAULT_SURVIVAL_WORK): Generator<number, TraySurvivalResult, void> {
  if (!Number.isSafeInteger(maximumWork) || maximumWork < 0) { throw new RangeError("Invalid survival work budget"); }
  let work = 0;
  const impossible = new Set<string>();

  function* visit(state: GameState): Generator<number, Outcome, void> {
    const empty = state.slots.filter((slot) => slot.plate === null);
    if (state.status !== "playing" || empty.length === 0) { return { status: "unsolvable" }; }
    // A transfer cannot occupy a previously empty slot. Distinct currently
    // empty slots therefore form a legal full witness with one slot to spare.
    if (empty.length > state.tray.length) {return {
      status: "solvable",
      witness: state.tray.map((plate, index) => ({ plateId: plate.id, targetSlotId: empty[index].id })),
    };}
    const key = stateKey(state);
    if (impossible.has(key)) { return { status: "unsolvable" }; }
    for (const { placement, placed } of options(state)) {
      const search = searchResolution(placed, placement.targetSlotId);
      let next = search.next();
      while (!next.done) {
        if (work >= maximumWork) {
          search.return({ candidates: [], visitedStates: 0, expandedStates: 0 });
          return { status: "budget-exhausted" };
        }
        work++;
        yield work;
        next = search.next();
      }
      const resolved = resolvePlacement(placed, placement.targetSlotId, next.value.candidates);
      const outcome = yield* visit(resolved.state);
      if (outcome.status === "budget-exhausted") { return outcome; }
      if (outcome.status === "solvable") { return { status: "solvable", witness: [placement, ...outcome.witness] }; }
    }
    impossible.add(key);
    return { status: "unsolvable" };
  }
  return { ...(yield* visit(game)), work };
}

export function certifyTraySurvival(game: GameState, maximumWork = DEFAULT_SURVIVAL_WORK): TraySurvivalResult {
  const search = searchTraySurvival(game, maximumWork);
  let next = search.next();
  while (!next.done) { next = search.next(); }
  return next.value;
}
