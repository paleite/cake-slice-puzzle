import { detonateBomb } from "./bombs";
import { GAME_CONFIG } from "./config";
import { generateTray } from "./generator";
import { DEFAULT_SURVIVAL_WORK, searchTraySurvival, type TraySurvivalResult } from "./tray-survival";
import type { GameState, SlotId } from "./types";

export type GeneratedTray = ReturnType<typeof generateTray>;
export const SURVIVAL_POLICY = { maximumCandidates: 8, maximumWork: DEFAULT_SURVIVAL_WORK } as const;
export type SurvivalPolicy = Readonly<{ maximumCandidates: number; maximumWork: number }>;
export type TrayGenerationResult = Readonly<{
  generated: GeneratedTray;
  status: "certified" | "fallback";
  firstStatus: TraySurvivalResult["status"];
  attempts: number;
  work: number;
  certificate: Extract<TraySurvivalResult, { status: "solvable" }>;
  /** If present, detonate this owned bomb before replaying the placement witness. */
  bombTargetSlotId?: SlotId;
}>;

/** Caller owns the resolved board; we own only the next tray and RNG stream.
 * Unknown candidates may be skipped in search of a certificate but are
 * never called impossible. After normal attempts, certify using an owned
 * bomb or construct a guaranteed emergency tray. No uncertified draw escapes. */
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
  const attempts = policy.maximumCandidates;
  // An interior blast frees five slots regardless of their prior contents.
  // A bomb is only a witness action; generation never spends inventory.
  const bombTargetSlotId = "c1";
  const blasted = detonateBomb(game, bombTargetSlotId);
  if (blasted !== null) {
    const empty = blasted.slots.filter(slot => slot.plate === null);
    return {
      generated: { tray: original.tray, seed: generated.seed }, status: "certified", firstStatus, attempts, work, bombTargetSlotId,
      certificate: { status: "solvable", work: 0, witness: original.tray.map((plate, index) => ({ plateId: plate.id, targetSlotId: empty[index].id })) },
    };
  }
  // Complete homogeneous cakes clear themselves immediately. Use the
  // minimum number needed to preserve at least one free slot at refill.
  const empty = game.slots.filter(slot => slot.plate === null);
  const rescueCount = Math.max(0, GAME_CONFIG.traySize + 1 - empty.length);
  const tray = original.tray.map((plate, index) => index < rescueCount ? {
    ...plate, slices: Array.from({ length: GAME_CONFIG.plateCapacity }, () => ({ cakeTypeId: plate.slices[0].cakeTypeId })),
  } : plate);
  const witness = tray.map((plate, index) => ({
    plateId: plate.id,
    targetSlotId: empty[index < rescueCount ? 0 : index - rescueCount].id,
  }));
  return {
    generated: { tray, seed: generated.seed }, status: "fallback", firstStatus, attempts, work,
    certificate: { status: "solvable", work: 0, witness },
  };
}

export function generateSurvivableTray(game: GameState, policy: SurvivalPolicy = SURVIVAL_POLICY): TrayGenerationResult {
  const search = searchSurvivableTray(game, policy);
  let next = search.next();
  while (!next.done) { next = search.next(); }
  return next.value;
}
