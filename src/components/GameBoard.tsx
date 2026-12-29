import { type CSSProperties,lazy, memo, Suspense, useMemo, useState } from "react";

import { canDetonate } from "../game/bombs";
import { SLOT_LAYOUT } from "../game/geometry";
import { diagnostics, enhancedGraphics } from "../lib/diagnostics";
import { boardPath } from "../presentation/board-tabletop";
import { buildBoardView } from "../presentation/board-view";
import {
  ART_ORIGIN, BOARD_VIEWBOX, createObjectProjection,
  getBoardPosition, getCellTarget, objectTransform, projectBoard,
} from "../presentation/camera";
import { getPresentationStep } from "../presentation/model";
import { getBeatDurationMs } from "../presentation/timing";
import { useGameStore } from "../store/game-store";
import { ActivationWave } from "./ActivationWave";
import { BombBlast } from "./BombBlast";
import { PlateArt } from "./PlateArt";
import { PlateScene } from "./PlateScene";
import { SliceFlight } from "./SliceFlight";
import { SplitArt } from "./SplitArt";
import { useCommitCount } from "./use-commit-count";

const PixiBoard = lazy(() => import("./PixiBoard").catch(() => ({
  default: () => <div className="board-diagnostic-placeholder" role="alert">Could not load the renderer. <a href="?profile=legacy">Try previous rendering</a></div>,
})));


const staticSlots = new Map(SLOT_LAYOUT.map(slot => {
  const position = getBoardPosition(slot.row, slot.column);
  return [slot.id, { position, projection: createObjectProjection(position), target: getCellTarget(position) }] as const;
}));

export const GameBoard = memo(function GameBoardComponent() {
  useCommitCount("GameBoard");
  const bombArmed = useGameStore((state) => state.bombArmed);
  const bombBlast = useGameStore((state) => state.bombBlast);
  const game = useGameStore((state) => state.game);
  const slots = useGameStore((state) => state.pendingPlacement?.startState.slots ?? state.game.slots);
  const pendingPlacement = useGameStore((state) => state.pendingPlacement);
  const pendingActivation = useGameStore((state) => state.pendingActivationStartedAt !== null);
  const nextPresentationId = useGameStore((state) => state.nextPresentationId);
  const pending = pendingPlacement !== null;
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const placementQueue = useGameStore((state) => state.placementQueue);
  const placeSelectedPlate = useGameStore((state) => state.placeSelectedPlate);
  const presentation = useGameStore((state) => state.presentation);
  const view = useMemo(() => buildBoardView({ slots }, presentation), [slots, presentation]);
  const pixi = diagnostics.renderer === "pixi" && !diagnostics.noBoard;
  const [pixiReady, setPixiReady] = useState(false);
  const clearEvents = presentation?.phase === "resolve" ? getPresentationStep(presentation)?.events ?? [] : [];
  const sceneSlots = view.slots.map((slot) => {
    const { position, projection, target } = staticSlots.get(slot.id)!;
    const hidden = view.hiddenSliceIndexes.get(slot.id);
    // While a predecessor is active, occupancy is not an input-time fact.
    const available = (!pixi || pixiReady) && (bombArmed
      ? canDetonate(game, slot.id)
      : selectedPlateId !== null && (pending || view.isAnimating || placementQueue.length > 0 || slot.plate === null));
    const visibleCount = slot.plate === null ? 0 : slot.plate.slices.length - (hidden?.size ?? 0);
    const classNames = ["board-scene__plate"];
    if (view.clearingSlotIds.has(slot.id)) { classNames.push("board-scene__plate--clearing"); }
    else if (view.arrivedSlotIds.has(slot.id)) { classNames.push("board-scene__plate--arrived"); }
    else if (view.placedSlotId === slot.id) { classNames.push("board-scene__plate--placed"); }
    return { slot, position, projection, target, hidden, available, visibleCount, className: classNames.join(" ") };
  });

  const split = diagnostics.renderer === "split";
  const svgEnabled = !pixi && !diagnostics.noBoard;
  const tabletop = svgEnabled ? (
    <>
      <defs>
        {!diagnostics.noGradients && <linearGradient id="board-tabletop" x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="#fffaf1"/><stop offset="1" stopColor="#ffead9"/>
        </linearGradient>}
        {enhancedGraphics && <filter id="board-table-shadow" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="5"/></filter>}
      </defs>
      <path d={boardPath} transform="translate(0 5)" fill="#a46d51" opacity={enhancedGraphics ? ".16" : ".08"} filter={enhancedGraphics ? "url(#board-table-shadow)" : undefined} strokeLinejoin="round"/>
      <path d={boardPath} fill={diagnostics.noGradients ? "#fff2e5" : "url(#board-tabletop)"} stroke="#e6c6af" strokeWidth="5" strokeLinejoin="round"/>
      <path d={boardPath} fill="none" stroke="#fffdf6" strokeWidth="2" strokeLinejoin="round"/>
    </>
  ) : null;
  const plates = svgEnabled ? sceneSlots.slice().sort((left, right) => right.projection.anchor.depth - left.projection.anchor.depth).map(({ slot, projection, hidden, className }) => {
    const art = slot.plate === null ? <PlateArt projection={projection} empty/> : (
      <g className={className}>
        <PlateScene
          plate={slot.plate}
          projection={projection}
          rotationDegrees={view.plateRotations.get(slot.id) ?? 0}
          animateRotation={presentation?.phase === "rotate" || presentation?.phase === "settle"}
          hiddenSliceIndexes={hidden}
          sectorMotion={view.sectorMotions.get(slot.id)}
          motionBeatKey={presentation === null || !view.sectorMotions.has(slot.id) ? undefined : `${presentation.id}:${presentation.index}:${presentation.phase}`}
          motionDurationMs={presentation === null || !view.sectorMotions.has(slot.id) ? undefined : getBeatDurationMs(presentation)}
          rotationDurationMs={presentation === null ? undefined : getBeatDurationMs(presentation)}
        />
      </g>
    );
    return split
      ? <SplitArt key={slot.id} anchor={projection.anchor} kind="plate">{art}</SplitArt>
      : <g key={slot.id} transform={objectTransform(projection)}>{art}</g>;
  }) : [];
  const flights = svgEnabled ? view.flights.map((flight) => (
    <SliceFlight key={`flight:${presentation?.id ?? 0}:${view.stepIndex}:${flight.event.targetSlotId}:${flight.targetSectorIndex}`} flight={flight} split={split}/>
  )) : [];
  const rewards = diagnostics.noBoard ? [] : clearEvents.map((event) => {
    if (event.type !== "clear") { return null; }
    const sceneSlot = sceneSlots.find(({ slot }) => slot.id === event.slotId);
    if (sceneSlot === undefined) { return null; }
    const point = projectBoard({ ...sceneSlot.position, z: 25 });
    const key = `reward:${presentation?.id}:${view.stepIndex}:${event.slotId}`;
    const rewardDelay = view.clearDelays.get(event.slotId) ?? 0;
    if (pixi) { return <span key={key} className="board-pixi-reward" aria-hidden="true" style={{ left: `${point.x / BOARD_VIEWBOX.width * 100}%`, top: `${point.y / BOARD_VIEWBOX.height * 100}%`, "--reward-delay": `${rewardDelay}ms` } as CSSProperties}><span>+{event.score}</span></span>; }
    return split
      ? <SplitArt key={key} anchor={point} kind="reward"><text className="board-scene__reward" x={ART_ORIGIN.x} y={ART_ORIGIN.y} textAnchor="middle">+{event.score}</text></SplitArt>
      : <text className="board-scene__reward" key={key} x={point.x} y={point.y} textAnchor="middle">+{event.score}</text>;
  });

  return (
    <section
      className={view.isAnimating ? "board board--animating" : "board"}
      aria-label="Cake board"
      aria-busy={pending || view.isAnimating || placementQueue.length > 0 || (pixi && !pixiReady)}
      data-renderer={diagnostics.noBoard ? "none" : diagnostics.renderer}
      style={{
        "--clear-ms": `${view.clearDurationMs}ms`,
        "--board-aspect": BOARD_VIEWBOX.width / BOARD_VIEWBOX.height,
      } as CSSProperties}
    >
      {diagnostics.noBoard ? (
        <div className="board-diagnostic-placeholder" role="status">Board rendering disabled for diagnosis</div>
      ) : pixi ? (
        <>
          <Suspense fallback={<div className="board-diagnostic-placeholder" role="status">Loading PixiJS…</div>}>
            <PixiBoard view={view} presentation={presentation} onReadyChange={setPixiReady}/>
          </Suspense>
          {pixiReady && rewards}
        </>
      ) : (
        <>
          <svg className="board-scene" viewBox={`0 0 ${BOARD_VIEWBOX.width} ${BOARD_VIEWBOX.height}`} aria-hidden="true">
            {tabletop}
            {!split && plates}
            {!split && flights}
            {!split && rewards}
          </svg>
          {split && plates}
          {split && flights}
          {split && rewards}
        </>
      )}
      {!diagnostics.noBoard && (presentation !== null || (pendingActivation && pendingPlacement !== null)) && <ActivationWave key={presentation?.id ?? nextPresentationId} presentation={presentation} pending={pendingActivation ? pendingPlacement ?? undefined : undefined}/>}
      {!diagnostics.noBoard && bombBlast !== null && <BombBlast blast={bombBlast} viewBox={BOARD_VIEWBOX}/>}
      {!diagnostics.noBoard && sceneSlots.map(({ slot, target, available, visibleCount }) => {
        const slotName = `row ${slot.row + 1}, column ${slot.column + 1}`;
        const queuedPositions = placementQueue.flatMap((command, index) => command.targetSlotId === slot.id ? [index + 1] : []);
        const slotLabel = slot.plate === null ? `Empty slot, ${slotName}` : `Slot, ${slotName}: ${visibleCount} cake slices`;
        const label = queuedPositions.length === 0 ? slotLabel : `${slotLabel}; queued ${queuedPositions.join(", ")}`;
        return (
          <button
            key={slot.id}
            type="button"
            className={`board-slot${bombArmed ? " board-slot--bomb" : ""}`}
            style={target}
            disabled={!available}
            onClick={() => placeSelectedPlate(slot.id)}
            aria-label={bombArmed ? `Detonate bomb at ${slotName}` : label}
            data-slot-id={slot.id}
            data-queued={queuedPositions.length || undefined}
          >
            {queuedPositions.length > 0 && <span className="board-slot__queue" aria-hidden="true">{queuedPositions.join(" · ")}</span>}
          </button>
        );
      })}
    </section>
  );
});
