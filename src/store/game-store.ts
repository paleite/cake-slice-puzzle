import { create } from "zustand";

import { blastSlots, bombInventory, detonateBomb } from "../game/bombs";
import { GAME_CONFIG } from "../game/config";
import { createNewGame, finishPlacement, preparePlacement } from "../game/game";
import { SLOT_LAYOUT } from "../game/geometry";
import { hasMatchingNeighbor, type ResolutionRequest } from "../game/resolution-request";
import type { GeneratedTray } from "../game/survivable-generator";
import type { GameEvent, GameState, SlotId } from "../game/types";
import { activeNow, isPageSuspended, setPageHidden } from "../lib/page-lifecycle";
import { debugCount } from "../lib/performance-debug";
import { beginMeasure, endMeasure, recordBreadcrumb, recordDuration, recordingId } from "../lib/performance-recorder";
import { clearGameStorage, loadGame, recordHighScore, saveGame } from "../lib/persistence";
import {
  createPresentation,
  finishPresentationStep as advanceStep,
  type Presentation,
} from "../presentation/model";
import { prefersReducedMotion } from "../presentation/motion";
import { STEP_TIMING } from "../presentation/timing";
import { createResolverClient } from "../worker/resolution-client";
import type { CachedPlan } from "../worker/resolution-scheduler";
import {
  canSelectPlate, nextAvailablePlate,   type PlacementCommand, type PlacementRejection,
rejectionReason,
} from "./placement-queue";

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
  placementQueue: readonly PlacementCommand[];
  placementRejections: readonly PlacementRejection[];
  nextCommandId: number;
  history: HistoryEntry[];
  bombArmed: boolean;
  bombBlast: { id: number; anchorSlotId: SlotId; slotIds: readonly SlotId[] } | null;
  toggleBomb: () => void;
  selectPlate: (plateId: string) => void;
  placeSelectedPlate: (slotId: SlotId) => void;
  finishPresentationStep: () => void;
  drainQueue: () => void;
  undo: () => void;
  restart: () => void;
  factoryReset: () => boolean;
};

const HISTORY_LIMIT = 200;
const resolverClient = createResolverClient();
const initialGame = loadGame() ?? createNewGame(Date.now() >>> 0);
const initialHighScore = recordHighScore(initialGame.score);

function freshSession(game: GameState) {
  return {
    game,
    bombArmed: false,
    bombBlast: null,
    selectedPlateId: game.tray[0]?.id ?? null,
    lastEvents: [],
    presentation: null,
    pendingPlacement: null,
    pendingActivationStartedAt: null,
    nextPresentationId: 1,
    placementQueue: [],
    placementRejections: [],
    history: [],
  };
}

export const useGameStore = create<GameStore>((set, get) => {
  // One owner of FIFO progress. Synchronous trivial moves and worker fallback
  // can finish within drainQueue; they must never recursively start a second pump.
  let draining = false;

  function drainQueue(): void {
    if (draining || isPageSuspended()) { return; }
    draining = true;
    const drainSpan = beginMeasure();
    try {
      while (!isPageSuspended()) {
        const current = get();
        if (current.pendingPlacement !== null || current.presentation !== null) { return; }
        const [head, ...remaining] = current.placementQueue;
        const command = head as (typeof current.placementQueue)[number] | undefined;
        if (command === undefined) { return; }
        const reason = rejectionReason(current.game, command);
        const startState = reason === null ? preparePlacement(current.game, command.plateId, command.targetSlotId) : null;
        if (startState === null) {
          const rejection: PlacementRejection = { command, reason: reason ?? "invalid-destination" };
          debugCount("queue.rejected");
          set({
            placementQueue: remaining,
            placementRejections: [...current.placementRejections, rejection].slice(-GAME_CONFIG.traySize),
            selectedPlateId: nextAvailablePlate({ ...current, placementQueue: remaining }, current.selectedPlateId),
          });
          continue;
        }
        executePlacement(current, command, remaining, startState);
      }
    } finally { draining = false; endMeasure("game.drainQueue", drainSpan); }
  }

  function executePlacement(currentStore: GameStore, command: PlacementCommand, remaining: readonly PlacementCommand[], startState: GameState): void {
    const slotId = command.targetSlotId;
    const request: ResolutionRequest = { startState, targetSlotId: slotId };
    const matchSpan = beginMeasure();
    const matching = hasMatchingNeighbor(request);
    endMeasure("game.hasMatchingNeighbor", matchSpan);
    const requestRecordingId = recordingId();
    const requestStartedAt = requestRecordingId === null ? 0 : performance.now();
    const activationStartedAt = matching && typeof document !== "undefined" && !prefersReducedMotion() ? activeNow() : null;
    set({
      placementQueue: remaining,
      pendingPlacement: request,
      pendingActivationStartedAt: activationStartedAt,
      selectedPlateId: nextAvailablePlate({ ...currentStore, placementQueue: remaining, pendingPlacement: request }, currentStore.selectedPlateId),
    });
    debugCount("queue.executed");
    debugCount("placement.started");

    const commit = (candidates: CachedPlan, refill?: GeneratedTray) => {
      // Only this request owns the authoritative board revision.
      const current = get();
      if (current.pendingPlacement !== request || current.game !== currentStore.game) {
        debugCount("placement.staleIgnored");
        return;
      }
      if (requestRecordingId !== null) { recordDuration("game.requestWall", performance.now() - requestStartedAt, requestRecordingId); }
      const commitSpan = beginMeasure();
      const result = finishPlacement(startState, slotId, candidates, refill);
      endMeasure("game.finishPlacement", commitSpan);
      if (recordingId() !== null) { recordBreadcrumb("placement.result", { target: slotId, candidates: candidates.length, steps: result.steps.length, events: result.events.length, refill: startState.tray.length === 0, workerRefill: refill !== undefined, matching }); }
      const pendingStart = current.pendingActivationStartedAt;
      const now = activeNow();
      const created = result.steps.length > 0 && !prefersReducedMotion() && !isPageSuspended()
        ? createPresentation(currentStore.nextPresentationId, slotId, result.startState, result.steps)
        : null;
      // Activation feedback starts before worker resolution. Clamp that pre-roll
      // to the activation beat so a slow search never skips the first clear.
      const startedAt = created?.phase === "activate" && pendingStart !== null
        ? Math.max(pendingStart, now - STEP_TIMING.activationMs)
        : now;
      const presentation = created === null ? null : {
        ...created,
        ...(created.phase === "activate" && pendingStart !== null ? { activationStartedAt: pendingStart } : {}),
        startedAt,
        phaseStartedAt: startedAt,
      };
      debugCount("placement.committed");
      if (activationStartedAt !== null) { debugCount("placement.planElapsedMs", activeNow() - activationStartedAt); }

      const highScore = recordHighScore(Math.max(currentStore.highScore, result.state.score));
      saveGame(result.state);
      const selection = nextAvailablePlate({ ...current, game: result.state, presentation, pendingPlacement: null }, current.selectedPlateId);
      set({
        game: result.state,
        highScore,
        highScoreBeforePlacement: currentStore.highScore,
        selectedPlateId: selection,
        lastEvents: result.events,
        presentation,
        pendingPlacement: null,
        pendingActivationStartedAt: null,
        nextPresentationId: presentation === null ? currentStore.nextPresentationId : currentStore.nextPresentationId + 1,
        history: [
          ...currentStore.history,
          { game: currentStore.game, selectedPlateId: command.plateId },
        ].slice(-HISTORY_LIMIT),
      });
      if (presentation === null) { drainQueue(); }
    };

    const needsRefillSearch = startState.tray.length === 0
      && startState.slots.filter(slot => slot.plate === null).length <= GAME_CONFIG.traySize;
    if (needsRefillSearch || matching) { resolverClient.resolve(request, commit); }
    else { commit([]); }
  }

  return {
    game: initialGame,
    highScore: initialHighScore,
    highScoreBeforePlacement: initialHighScore,
    selectedPlateId: initialGame.tray[0]?.id ?? null,
    lastEvents: [],
    presentation: null,
    pendingPlacement: null,
    pendingActivationStartedAt: null,
    nextPresentationId: 1,
    placementQueue: [],
    placementRejections: [],
    nextCommandId: 1,
    history: [],
    bombArmed: false,
    bombBlast: null,

    toggleBomb() {
      const current = get();
      if (isPageSuspended() || current.game.status !== "playing" || bombInventory(current.game).bombs === 0
        || current.pendingPlacement !== null || current.presentation !== null || current.placementQueue.length !== 0) { return; }
      set({ bombArmed: !current.bombArmed });
    },

    selectPlate(plateId) {
      const current = get();
      if (isPageSuspended() || (current.selectedPlateId === plateId && !current.bombArmed) || !canSelectPlate(current, plateId)) { return; }
      if (recordingId() !== null) { recordBreadcrumb("input.selectPlate"); }
      set({ selectedPlateId: plateId, placementRejections: [], bombArmed: false });
    },

    placeSelectedPlate(slotId) {
      const current = get();
      if (current.bombArmed) {
        if (isPageSuspended() || current.pendingPlacement !== null || current.presentation !== null || current.placementQueue.length !== 0) { return; }
        const game = detonateBomb(current.game, slotId);
        if (game === null) { return; }
        const affected = blastSlots(slotId);
        const slotIds = current.game.slots.filter(slot => slot.plate !== null && affected.includes(slot.id)).map(slot => slot.id);
        saveGame(game);
        set({
          game, bombArmed: false, lastEvents: [], placementRejections: [],
          highScoreBeforePlacement: current.highScore,
          bombBlast: prefersReducedMotion() ? null : { id: current.nextPresentationId, anchorSlotId: slotId, slotIds },
          nextPresentationId: current.nextPresentationId + 1,
          history: [...current.history, { game: current.game, selectedPlateId: current.selectedPlateId }].slice(-HISTORY_LIMIT),
        });
        return;
      }
      const plateId = current.selectedPlateId;
      if (isPageSuspended() || plateId === null || !canSelectPlate(current, plateId)) { return; }
      if (!SLOT_LAYOUT.some(slot => slot.id === slotId)) { return; }
      // Do not inspect slot occupancy here. Even an occupied destination may
      // become empty by the time the predecessor's exact result is presented.
      const command: PlacementCommand = { id: current.nextCommandId, plateId, targetSlotId: slotId };
      const placementQueue = [...current.placementQueue, command];
      if (recordingId() !== null) { recordBreadcrumb("input.place", { target: slotId, command: command.id, queueLength: placementQueue.length }); }
      const waitsForPredecessor = current.pendingPlacement !== null || current.presentation !== null || current.placementQueue.length > 0;
      set({
        placementQueue,
        bombBlast: null,
        nextCommandId: command.id + 1,
        selectedPlateId: waitsForPredecessor ? nextAvailablePlate({ ...current, placementQueue }, null) : plateId,
        placementRejections: [],
      });
      debugCount("queue.accepted");
      drainQueue();
    },

    finishPresentationStep() {
      const current = get();
      if (isPageSuspended() || current.presentation === null) { return; }
      const advanced = advanceStep(current.presentation);
      const presentation = advanced === null ? null : { ...advanced, phaseStartedAt: activeNow() };
      set({
        presentation,
        selectedPlateId: nextAvailablePlate({ ...current, presentation }, current.selectedPlateId),
      });
      if (presentation === null) { drainQueue(); }
    },

    drainQueue,

    undo() {
      const currentStore = get();
      if (currentStore.presentation !== null || currentStore.pendingPlacement !== null || currentStore.placementQueue.length !== 0) { return; }
      const previous = currentStore.history.at(-1);
      if (previous === undefined) { return; }
      const selectedPlateId = previous.selectedPlateId !== null
        && previous.game.tray.some(plate => plate.id === previous.selectedPlateId)
        ? previous.selectedPlateId : previous.game.tray[0]?.id ?? null;
      if (recordingId() !== null) { recordBreadcrumb("input.undo"); }
      saveGame(previous.game);
      set({
        game: previous.game,
        bombArmed: false,
        bombBlast: null,
        selectedPlateId,
        lastEvents: [],
        presentation: null,
        placementRejections: [],
        history: currentStore.history.slice(0, -1),
      });
    },

    restart() {
      if (recordingId() !== null) { recordBreadcrumb("input.restart"); }
      resolverClient.cancel();
      const game = createNewGame(Date.now() >>> 0);
      saveGame(game);
      set(freshSession(game));
    },

    factoryReset() {
      if (!clearGameStorage()) { return false; }
      resolverClient.cancel();
      const game = createNewGame(Date.now() >>> 0);
      // Do not call restart or saveGame: nothing from the old session may be persisted.
      // Reset before navigation so even a queued reply cannot restore old progress.
      set({ ...freshSession(game), highScore: 0, highScoreBeforePlacement: 0, nextCommandId: 1 });
      return true;
    },
  };
});

// Explicit legacy comparison mode only; the default schedules no speculation.
const unsubscribeResolution = useGameStore.subscribe((current, previous) => {
  if (current.pendingPlacement === null && current.placementQueue.length === 0 &&
    (current.game !== previous.game || current.selectedPlateId !== previous.selectedPlateId)) {
    resolverClient.schedule(current.game, current.selectedPlateId);
  }
});
function suspendPage() {
  setPageHidden(true);
  resolverClient.suspend();
}
function resumePage() {
  if (document.hidden) { return; }
  setPageHidden(false);
  resolverClient.resume();
  useGameStore.getState().drainQueue();
  const current = useGameStore.getState();
  if (current.pendingPlacement === null && current.placementQueue.length === 0) { resolverClient.schedule(current.game, current.selectedPlateId); }
}
function visibilityChanged() {
  if (document.hidden) { suspendPage(); }
  else { resumePage(); }
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("pagehide", suspendPage);
  window.addEventListener("pageshow", resumePage);
}
if (isPageSuspended()) { suspendPage(); }
else { resolverClient.schedule(initialGame, useGameStore.getState().selectedPlateId); }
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
