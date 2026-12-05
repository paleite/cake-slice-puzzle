import { GAME_CONFIG } from "./config";
import { getDifficulty } from "./progression";
import { randomInteger } from "./random";
import { CAKE_TYPES, type CakeTypeId, type Plate } from "./types";

function makePlateId(seed: number, index: number): string {
  return `plate-${seed}-${index}`;
}

export function generateTray(seed: number, cakesCleared: number): { tray: Plate[]; seed: number } {
  let currentSeed = seed;
  const difficulty = getDifficulty(cakesCleared);
  const availableTypes = CAKE_TYPES.slice(0, difficulty.flavorCount);
  const tray: Plate[] = [];

  for (let plateIndex = 0; plateIndex < GAME_CONFIG.traySize; plateIndex += 1) {
    const sliceCountResult = randomInteger(currentSeed, 2, difficulty.maximumSlices);
    currentSeed = sliceCountResult.seed;

    const slices: Plate["slices"] = [];
    let previousType: CakeTypeId | null = null;

    for (let sliceIndex = 0; sliceIndex < sliceCountResult.value; sliceIndex += 1) {
      const typeIndexResult = randomInteger(currentSeed, 0, availableTypes.length - 1);
      currentSeed = typeIndexResult.seed;
      let cakeTypeId = availableTypes[typeIndexResult.value];

      if (previousType !== null && sliceIndex > 0) {
        const repeatResult = randomInteger(currentSeed, 0, 99);
        currentSeed = repeatResult.seed;
        if (repeatResult.value < difficulty.repetitionBiasPercent) { cakeTypeId = previousType; }
      }

      slices.push({ cakeTypeId });
      previousType = cakeTypeId;
    }

    tray.push({
      id: makePlateId(currentSeed, plateIndex),
      slices,
    });
  }

  return { tray, seed: currentSeed };
}
