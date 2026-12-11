import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNewGame } from "../game/game";
import { loadGame, loadHighScore, recordHighScore, saveGame } from "./persistence";

const STORAGE_KEY = "cake-slice-puzzle:v1";
const HIGH_SCORE_STORAGE_KEY = "cake-slice-puzzle:high-score:v1";
let stored = new Map<string, string>();

function memoryStorage(onWrite?: () => void) {
  return {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      onWrite?.();
      stored.set(key, value);
    },
  };
}

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("game persistence", () => {
  it("round-trips a saved game", () => {
    const game = createNewGame(42);
    saveGame(game);
    expect(loadGame()).toEqual(game);
  });

  it("round-trips new flavors on the board and tray", () => {
    const initial = createNewGame(42);
    const game = { ...initial, cakesCleared: 110, slots: initial.slots.map((slot) => slot.id === "a0" ? { ...slot, plate: { id: "vanilla", slices: [{ cakeTypeId: "vanilla" as const }] } } : slot), tray: [{ id: "red-velvet", slices: [{ cakeTypeId: "red-velvet" as const }] }] };
    saveGame(game);
    expect(loadGame()).toEqual(game);
  });

  it("preserves bomb charges and rejects invalid inventory counts", () => {
    const game = { ...createNewGame(42), bombCharges: 7 };
    saveGame(game);
    expect(loadGame()).toEqual(game);
    const full = { ...game, bombCharges: 10 };
    saveGame(full);
    expect(loadGame()).toEqual(full);
    stored.set(STORAGE_KEY, JSON.stringify({ ...game, bombCharges: 11 }));
    expect(loadGame()).toBeNull();
  });

  it("rejects an incompatible save without throwing", () => {
    stored.set(STORAGE_KEY, JSON.stringify({ slots: [], tray: [] }));
    expect(loadGame()).toBeNull();
  });

  it("keeps playing when storage rejects writes", () => {
    vi.stubGlobal("localStorage", memoryStorage(() => {
      throw new Error("QuotaExceededError");
    }));
    expect(() => saveGame(createNewGame(1))).not.toThrow();
  });
});

describe("high score persistence", () => {
  it("starts at zero and never replaces a higher stored score", () => {
    expect(loadHighScore()).toBe(0);
    expect(recordHighScore(300)).toBe(300);
    expect(recordHighScore(100)).toBe(300);
    expect(recordHighScore(300)).toBe(300);
    expect(loadHighScore()).toBe(300);
    expect(recordHighScore(400)).toBe(400);
    expect(loadHighScore()).toBe(400);
  });

  it.each(["not-json", "-100", "1.5", '"300"', "null", "{}"])(
    "recovers from an invalid stored record: %s",
    (raw) => {
      stored.set(HIGH_SCORE_STORAGE_KEY, raw);
      expect(loadHighScore()).toBe(0);
      expect(recordHighScore(100)).toBe(100);
      expect(loadHighScore()).toBe(100);
    },
  );

  it("returns the earned record even when reads and writes throw", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("SecurityError"); },
      setItem: () => { throw new Error("QuotaExceededError"); },
    });
    expect(loadHighScore()).toBe(0);
    expect(recordHighScore(200)).toBe(200);
  });
});
