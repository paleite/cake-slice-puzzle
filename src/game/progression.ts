/** Difficulty is a deterministic function of completed cakes, never score,
 * board pressure, or player performance. Existing trays are not regenerated. */
export function getDifficulty(cakesCleared: number) {
  return {
    flavorCount: cakesCleared >= 35 ? 6 : cakesCleared >= 20 ? 5 : cakesCleared >= 5 ? 4 : 3,
    maximumSlices: cakesCleared >= 10 ? 4 : 3,
    repetitionBiasPercent: 45,
  };
}
