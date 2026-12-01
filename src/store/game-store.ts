import { create } from "zustand";
import { debugCount } from "../lib/performance-debug";
import { isPageSuspended, setPageHidden } from "../lib/page-lifecycle";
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
  pendingActivationStartedAt: number | null;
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
  pendingActivationStartedAt: null,
  nextPresentationId: 1,
  history: [],

  selectPlate: (plateId) => {
    const current = get();
    if (current.pendingPlacement !== null || current.selectedPlateId === plateId || !current.game.tray.some((plate) => plate.id === plateId)) return;
    set({ selectedPlateId: plateId });
  },

  placeSelectedPlate: (slotId) => {
    const currentStore = get();
    if (isPageSuspended() || currentStore.presentation !== null || currentStore.pendingPlacement !== null || currentStore.selectedPlateId === null) return;
    const startState = preparePlacement(currentStore.game, currentStore.selectedPlateId, slotId);
    if (startState === null) return;
    const request: ResolutionRequest = { startState, targetSlotId: slotId };
    const matching = hasMatchingNeighbor(request);
    const activationStartedAt = matching && typeof document !== "undefined" && !prefersReducedMotion() ? performance.now() : null;
    set({ pendingPlacement: request, pendingActivationStartedAt: activationStartedAt });
    debugCount("placement.started");

    const commit = (candidates: CachedPlan, refill?: GeneratedTray) => {
      // A restart or replacement of the game invalidates ownership, even if
      // a reply for the previous board was already queued for delivery.
      if (get().pendingPlacement !== request || get().game !== currentStore.game) { debugCount("placement.staleIgnored"); return; }
      const result = finishPlacement(startState, slotId, candidates, refill);

      const pendingStart = get().pendingActivationStartedAt;
      const presentation = result.steps.length > 0 && !prefersReducedMotion() && !isPageSuspended()
        ? createPresentation(currentStore.nextPresentationId, slotId, result.startState, result.steps)
        : null;
      if (presentation !== null && presentation.phase === "activate" && pendingStart !== null) presentation.activationStartedAt = pendingStart;
      debugCount("placement.committed");
      if (activationStartedAt !== null) debugCount("placement.planElapsedMs", performance.now() - activationStartedAt);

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
        pendingActivationStartedAt: null,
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
    if (needsRefillSearch || matching) resolverClient.resolve(request, commit);
    else commit([]);
  },

  finishPresentationStep: () => {
    if (isPageSuspended() || get().presentation === null) return;
    set((state) => ({ presentation: state.presentation === null ? null : advanceStep(state.presentation) }));
  },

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
      pendingActivationStartedAt: null,
      nextPresentationId: 1,
      history: [],
    });
  },
}));

// Explicit legacy comparison mode only; the default schedules no speculation.
const unsubscribeResolution = useGameStore.subscribe((current, previous) => {
  if (current.game !== previous.game || current.selectedPlateId !== previous.selectedPlateId) {
    resolverClient.schedule(current.game, current.selectedPlateId);
  }
});
function suspendPage() {
  setPageHidden(true);
  resolverClient.suspend();
  // The committed logical board is already final; discard only presentation.
  const current = useGameStore.getState();
  if (current.presentation !== null || current.pendingActivationStartedAt !== null) {
    useGameStore.setState({ presentation: null, pendingActivationStartedAt: null });
  }
}
function resumePage() {
  if (document.hidden) return;
  setPageHidden(false);
  resolverClient.resume();
  const current = useGameStore.getState();
  if (current.pendingPlacement === null) resolverClient.schedule(current.game, current.selectedPlateId);
}
function visibilityChanged() {
  if (document.hidden) suspendPage();
  else resumePage();
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("pagehide", suspendPage);
  window.addEventListener("pageshow", resumePage);
}
if (isPageSuspended()) suspendPage();
else resolverClient.schedule(initialGame, useGameStore.getState().selectedPlateId);
import.meta.hot?.dispose(() => {
  unsubscribeResolution();
  resolverClient.dispose();
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", visibilityChanged);
    window.removeEventListener("pagehide", suspendPage);
    window.removeEventListener("pageshow", resumePage);
  }
  setPageHidden(false);
});
