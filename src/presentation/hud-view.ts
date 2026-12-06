import type { GAME_CONFIG } from "../game/config";
import type { GameEvent, GameState, Plate, ResolveStep } from "../game/types";
import {
  type GamePhase,
  getGamePhase,
  getPresentationCakesCleared,
  getPresentationScore,
  getPresentationStep,
  type Presentation,
} from "./model";

export type ComboCelebration = Readonly<{ count: number; points: number; label: string }>;

export function getComboCelebration(events: readonly GameEvent[]): ComboCelebration | null {
  const clears = events.filter((event) => event.type === "clear");
  const count = clears.length;
  if (count < 2) { return null; }
  const labels = ["Double", "Triple", "Quadruple", "Quintuple"];
  return { count, points: clears.reduce((sum, clear) => sum + clear.score, 0), label: (labels[count - 2] ?? `${count}× combo`) + "!" };
}

export type HudView = {
  score: number;
  cakesCleared: number;
  message: string;
  phase: GamePhase;
  combo: ComboCelebration | null;
};

const TRAY_SLOT_IDS = ["left", "center", "right"] as const satisfies { readonly length: typeof GAME_CONFIG.traySize };

type TraySlotView = Readonly<{
  id: typeof TRAY_SLOT_IDS[number];
  plate: Plate | null;
}>;

export type TrayView = {
  slots: readonly TraySlotView[];
  isResolving: boolean;
};

const DEFAULT_MESSAGE = "Build complete cakes of six matching slices.";

function formatSliceCount(sliceCount: number): string {
  return `${sliceCount} slice${sliceCount === 1 ? "" : "s"} merged`;
}

export function describeResolveStep(step: ResolveStep): string {
  const clear = step.events.find((event) => event.type === "clear");
  if (clear !== undefined) { return `Cake cleared +${clear.score}`; }
  const sliceCount = step.events.reduce(
    (total, event) => total + (event.type === "transfer" ? event.sliceCount : 0),
    0,
  );
  return formatSliceCount(sliceCount);
}

export function describeEvents(events: readonly GameEvent[]): string {
  const combo = getComboCelebration(events);
  if (combo !== null) { return `${combo.label} +${combo.points.toLocaleString()}`; }
  const lastEvent = events.at(-1);
  if (lastEvent === undefined) { return DEFAULT_MESSAGE; }
  return lastEvent.type === "clear"
    ? `Cake cleared +${lastEvent.score}`
    : formatSliceCount(lastEvent.sliceCount);
}

function describePresentation(presentation: Presentation, lastEvents: readonly GameEvent[]): string {
  if (presentation.phase === "activate") { return "Activating connected matching cakes…"; }
  if (presentation.phase === "rotate") { return "Aligning slices…"; }
  if (presentation.phase === "settle") { return describeEvents(lastEvents); }
  const step = getPresentationStep(presentation);
  return step === undefined ? describeEvents(lastEvents) : describeResolveStep(step);
}

export function buildHudView(
  state: Pick<GameState, "score" | "cakesCleared" | "status">,
  presentation: Presentation | null,
  lastEvents: readonly GameEvent[],
): HudView {
  return {
    score: presentation === null ? state.score : getPresentationScore(presentation),
    cakesCleared: presentation === null ? state.cakesCleared : getPresentationCakesCleared(presentation),
    message: presentation === null ? describeEvents(lastEvents) : describePresentation(presentation, lastEvents),
    phase: getGamePhase(state.status, presentation),
    combo: presentation === null ? getComboCelebration(lastEvents) : null,
  };
}

export function buildTrayView(
  state: Pick<GameState, "tray">,
  presentation: Presentation | null,
): TrayView {
  const plates = presentation === null ? state.tray : presentation.startState.tray;
  return {
    slots: TRAY_SLOT_IDS.map((id, index) => ({ id, plate: plates[index] ?? null })),
    isResolving: presentation !== null,
  };
}
