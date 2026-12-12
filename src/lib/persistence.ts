import { z } from "zod";

import { MAX_BOMB_CHARGES } from "../game/bombs";
import { GAME_CONFIG } from "../game/config";
import { SLOT_LAYOUT } from "../game/geometry";
import { CAKE_TYPES, type GameState, type SlotId } from "../game/types";
import { debugCount } from "./performance-debug";
import { beginMeasure, endMeasure } from "./performance-recorder";

const STORAGE_PREFIX = "cake-slice-puzzle:";
const STORAGE_KEY = STORAGE_PREFIX + "v1";
const HIGH_SCORE_STORAGE_KEY = STORAGE_PREFIX + "high-score:v1";

const SLOT_IDS = SLOT_LAYOUT.map((slot) => slot.id) as [SlotId, ...SlotId[]];

const sliceSchema = z.object({ cakeTypeId: z.enum(CAKE_TYPES) });
const plateSchema = z.object({ id: z.string(), slices: z.array(sliceSchema).max(GAME_CONFIG.plateCapacity) });
const slotSchema = z.object({
  id: z.enum(SLOT_IDS),
  row: z.number().int(),
  column: z.number().int(),
  plate: plateSchema.nullable(),
});
const gameStateSchema = z.object({
  slots: z.array(slotSchema).length(SLOT_LAYOUT.length),
  tray: z.array(plateSchema).max(GAME_CONFIG.traySize),
  score: z.number().int().nonnegative(),
  cakesCleared: z.number().int().nonnegative(),
  bombCharges: z.number().int().min(0).max(MAX_BOMB_CHARGES).optional(),
  status: z.enum(["playing", "resolving", "game-over"]),
  randomSeed: z.number().int().nonnegative(),
});

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) { return null; }
    const result = gameStateSchema.safeParse(JSON.parse(raw));
    if (!result.success) { return null; }
    return { ...result.data, status: result.data.status === "resolving" ? "playing" : result.data.status };
  } catch {
    return null;
  }
}

export function saveGame(state: GameState): void {
  const span = beginMeasure();
  try {
    const serialized = JSON.stringify(state);
    if (localStorage.getItem(STORAGE_KEY) === serialized) { return; }
    localStorage.setItem(STORAGE_KEY, serialized);
    debugCount("storage.gameWrites");
    debugCount("storage.gameCharacters", serialized.length);
  } catch {
    // Storage can be unavailable (private mode) or full; the game keeps running without persistence.
  } finally { endMeasure("storage.saveGame", span); }
}

export function loadHighScore(): number {
  try {
    const raw = localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
    if (raw === null) { return 0; }
    const result = gameStateSchema.shape.score.safeParse(JSON.parse(raw));
    return result.success ? result.data : 0;
  } catch {
    return 0;
  }
}

// Return the record even when persistence is unavailable, so the current
// session can still track its personal best.
export function recordHighScore(score: number): number {
  const storedHighScore = loadHighScore();
  const highScore = Math.max(storedHighScore, score);
  if (highScore > storedHighScore) {
    try {
      localStorage.setItem(HIGH_SCORE_STORAGE_KEY, JSON.stringify(highScore));
      debugCount("storage.highScoreWrites");
    } catch {
      // Keep the in-memory record if storage is unavailable or full.
    }
  }
  return highScore;
}

/** Delete the entire game-owned namespace, including obsolete and future keys.
 * Other projects on the same origin and the offline asset cache are not player data. */
export function clearGameStorage(): boolean {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) {
      if (key !== null && key.startsWith(STORAGE_PREFIX)) { localStorage.removeItem(key); }
    }
    return true;
  } catch {
    // Unlike ordinary persistence, a destructive reset must not claim success if deletion failed.
    return false;
  }
}
