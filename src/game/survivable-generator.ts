import { generateTray } from "./generator";
import { DEFAULT_SURVIVAL_WORK, searchTraySurvival, type TraySurvivalResult } from "./tray-survival";
import type { GameState } from "./types";

export type GeneratedTray = ReturnType<typeof generateTray>;
export const SURVIVAL_POLICY = { maximumCandidates: 8, maximumWork: DEFAULT_SURVIVAL_WORK } as const;
export type SurvivalPolicy = Readonly<{ maximumCandidates: number; maximumWork: number }>;
export type TrayGenerationResult = Readonly<{
  generated: GeneratedTray;
  status: "certified" | "fallback";
  firstStatus: TraySurvivalResult["status"];
  attempts: number;
  work: number;
  certificate: TraySurvivalResult | null;
}>;

/** Caller owns the resolved board; we own only the next tray and RNG stream.
 * Unknown candidates may be skipped in search of a certificate but are
 * never called impossible. If all attempts fail, retain the first tray
 * while advancing the RNG through every sampled candidate. */
export function* searchSurvivableTray(game: GameState, policy: SurvivalPolicy = SURVIVAL_POLICY): Generator<number, TrayGenerationResult, void> {
  if (game.status !== "playing" || game.tray.length !== 0 || game.slots.every((slot) => slot.plate !== null)) {
    throw new RangeError("Refill requires a live board and exhausted tray");
  }
  if (!Number.isSafeInteger(policy.maximumCandidates) || policy.maximumCandidates < 1
      || !Number.isSafeInteger(policy.maximumWork) || policy.maximumWork < 0) {throw new RangeError("Invalid tray generation policy");}
  const original = generateTray(game.randomSeed, game.cakesCleared);
  let generated = original;
  let firstStatus: TraySurvivalResult["status"] = "budget-exhausted";
  let work = 0;
  for (let attempt = 1; attempt <= policy.maximumCandidates; attempt++) {
    const result = yield* searchTraySurvival({ ...game, tray: generated.tray }, policy.maximumWork);
    work += result.work;
    if (attempt === 1) { firstStatus = result.status; }
    if (result.status === "solvable") { return { generated, status: "certified", firstStatus, attempts: attempt, work, certificate: result }; }
    if (attempt < policy.maximumCandidates) {
      // Also yield between candidate attempts even when the search budget is zero.
      yield work;
      generated = generateTray(generated.seed, game.cakesCleared);
    }
  }
  return { generated: { tray: original.tray, seed: generated.seed }, status: "fallback", firstStatus, attempts: policy.maximumCandidates, work, certificate: null };
}

export function generateSurvivableTray(game: GameState, policy: SurvivalPolicy = SURVIVAL_POLICY): TrayGenerationResult {
  const search = searchSurvivableTray(game, policy);
  let next = search.next();
  while (!next.done) { next = search.next(); }
  return next.value;
}
