/** Difficulty is a deterministic function of completed cakes, never score,
 * board pressure, or player performance. Existing trays are not regenerated. */
export function getDifficulty(cakesCleared: number) {
  return {
    flavorCount: cakesCleared >= 110 ? 8 : cakesCleared >= 65 ? 7 : cakesCleared >= 15 ? 6 : cakesCleared >= 10 ? 5 : cakesCleared >= 5 ? 4 : 3,
    maximumSlices: cakesCleared >= 10 ? 4 : 3,
    repetitionBiasPercent: 45,
  };
}
