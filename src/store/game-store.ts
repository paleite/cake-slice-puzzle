import { create } from "zustand";
import { GAME_CONFIG } from "../game/config";
import { createNewGame, finishPlacement, preparePlacement } from "../game/game";
import { hasMatchingNeighbor, type ResolutionRequest } from "../game/resolution-request";
import { createResolverClient } from "../worker/resolution-client";
import type { GeneratedTray } from "../game/survivable-generator";
import type { CachedPlan } from "../worker/resolution-scheduler";
import type { GameEvent, GameState, SlotId } from "../game/types";
import { prefersReducedMotion } from "../presentation/motion";
import {
  createPresentation,
  finishPresentationStep as advanceStep,
  type Presentation,
} from "../presentation/model";
import { loadGame, recordHighScore, saveGame } from "../lib/persistence";

type HistoryEntry = {
  game: GameState;
  selectedPlateId: string | null;
};

type GameStore = {
  game: GameState;
  highScore: number;
  highScoreBeforePlacement: number;
  selectedPlateId: string | null;
  lastEvents: GameEvent[];
  presentation: Presentation | null;
  pendingPlacement: ResolutionRequest | null;
  nextPresentationId: number;
  history: HistoryEntry[];
  selectPlate: (plateId: string) => void;
  placeSelectedPlate: (slotId: SlotId) => void;
  finishPresentationStep: () => void;
  undo: () => void;
  restart: () => void;
};

const HISTORY_LIMIT = 200;
const resolverClient = createResolverClient();
const initialGame = loadGame() ?? createNewGame(Date.now() >>> 0);

const initialHighScore = recordHighScore(initialGame.score);

export const useGameStore = create<GameStore>((set, get) => ({
  game: initialGame,
  highScore: initialHighScore,
  highScoreBeforePlacement: initialHighScore,
  selectedPlateId: initialGame.tray[0]?.id ?? null,
  lastEvents: [],
  presentation: null,
  pendingPlacement: null,
  nextPresentationId: 1,
  history: [],

  selectPlate: (plateId) => {
    const current = get();
    if (current.pendingPlacement !== null || !current.game.tray.some((plate) => plate.id === plateId)) return;
    set({ selectedPlateId: plateId });
  },

  placeSelectedPlate: (slotId) => {
    const currentStore = get();
    if (currentStore.presentation !== null || currentStore.pendingPlacement !== null || currentStore.selectedPlateId === null) return;
    const startState = preparePlacement(currentStore.game, currentStore.selectedPlateId, slotId);
    if (startState === null) return;
    const request: ResolutionRequest = { startState, targetSlotId: slotId };
    set({ pendingPlacement: request });

    const commit = (candidates: CachedPlan, refill?: GeneratedTray) => {
      // A restart or replacement of the game invalidates ownership, even if
      // a reply for the previous board was already queued for delivery.
      if (get().pendingPlacement !== request || get().game !== currentStore.game) return;
      const result = finishPlacement(startState, slotId, candidates, refill);

      const presentation = result.steps.length > 0 && !prefersReducedMotion()
        ? createPresentation(currentStore.nextPresentationId, slotId, result.startState, result.steps)
        : null;

      const highScore = recordHighScore(Math.max(currentStore.highScore, result.state.score));
      saveGame(result.state);
      set({
        game: result.state,
        highScore,
        highScoreBeforePlacement: currentStore.highScore,
        selectedPlateId: result.state.tray[0]?.id ?? null,
        lastEvents: result.events,
        presentation,
        pendingPlacement: null,
        nextPresentationId: presentation === null
          ? currentStore.nextPresentationId
          : currentStore.nextPresentationId + 1,
        history: [
          ...currentStore.history,
          { game: currentStore.game, selectedPlateId: currentStore.selectedPlateId },
        ].slice(-HISTORY_LIMIT),
      });
    };

    const needsRefillSearch = startState.tray.length === 0
      && startState.slots.filter((slot) => slot.plate === null).length <= GAME_CONFIG.traySize;
    if (needsRefillSearch || hasMatchingNeighbor(request)) resolverClient.resolve(request, commit);
    else commit([]);
  },

  finishPresentationStep: () => set((state) => ({
    presentation: state.presentation === null ? null : advanceStep(state.presentation),
  })),

  undo: () => {
    const currentStore = get();
    if (currentStore.presentation !== null || currentStore.pendingPlacement !== null) return;
    const previous = currentStore.history[currentStore.history.length - 1];
    if (previous === undefined) return;

    const selectedPlateId = previous.selectedPlateId !== null
      && previous.game.tray.some((plate) => plate.id === previous.selectedPlateId)
      ? previous.selectedPlateId
      : previous.game.tray[0]?.id ?? null;

    saveGame(previous.game);
    set({
      game: previous.game,
      selectedPlateId,
      lastEvents: [],
      presentation: null,
      history: currentStore.history.slice(0, -1),
    });
  },

  restart: () => {
    resolverClient.cancel();
    const game = createNewGame(Date.now() >>> 0);
    saveGame(game);
    set({
      game,
      selectedPlateId: game.tray[0]?.id ?? null,
      lastEvents: [],
      presentation: null,
      pendingPlacement: null,
      nextPresentationId: 1,
      history: [],
    });
  },
}));

// The committed logical board is already final during presentation. Start
// speculation immediately, not after the last animation frame.
const unsubscribeResolution = useGameStore.subscribe((current, previous) => {
  if (current.game !== previous.game || current.selectedPlateId !== previous.selectedPlateId) {
    resolverClient.schedule(current.game, current.selectedPlateId);
  }
});
resolverClient.schedule(initialGame, useGameStore.getState().selectedPlateId);
import.meta.hot?.dispose(() => {
  unsubscribeResolution();
  resolverClient.dispose();
});
