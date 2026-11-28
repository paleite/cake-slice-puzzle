import { GAME_CONFIG } from "./config";

/** Cumulative reward for a single placement. Additional unobserved tiers
 * extend the last marginal reward; they are not assumed impossible. */
export function getComboScore(cakesCleared: number): number {
  const totals = [0, GAME_CONFIG.baseClearScore, 500, 3_000, 10_000, 30_000];
  return cakesCleared < totals.length
    ? totals[cakesCleared]
    : totals[5] + (cakesCleared - 5) * 20_000;
}

/** Award only the difference so individual clear events sum to the combo. */
export function getClearScore(cakesAlreadyCleared: number): number {
  return getComboScore(cakesAlreadyCleared + 1) - getComboScore(cakesAlreadyCleared);
}
