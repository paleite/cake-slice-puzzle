import type { CSSProperties } from "react";
import { enhancedGraphics } from "../lib/diagnostics";
import { buildBoardView } from "../presentation/board-view";
import {
  BOARD_VIEWBOX, TABLE_HEIGHT, COLUMN_PITCH, ROW_PITCH, createObjectProjection,
  getBoardPosition, getCellTarget, objectTransform, projectBoard,
} from "../presentation/camera";
import { getPresentationStep } from "../presentation/model";
import { getBeatDurationMs, STEP_TIMING } from "../presentation/timing";
import { useGameStore } from "../store/game-store";
import { PlateScene } from "./Plate";
import { PlateArt } from "./PlateArt";
import { SliceFlight } from "./SliceFlight";

const boardCorners = [
  [-2 * COLUMN_PITCH - 8, -2.5 * ROW_PITCH - 8],
  [2 * COLUMN_PITCH + 8, -2.5 * ROW_PITCH - 8],
  [2 * COLUMN_PITCH + 8, 2.5 * ROW_PITCH + 8],
  [-2 * COLUMN_PITCH - 8, 2.5 * ROW_PITCH + 8],
].map(([x, y]) => projectBoard({ x, y, z: TABLE_HEIGHT }));
const boardPath = "M" + boardCorners.map((point) => `${point.x} ${point.y}`).join(" L") + " Z";

export function GameBoard() {
  const slots = useGameStore((state) => state.pendingPlacement?.startState.slots ?? state.game.slots);
  const pending = useGameStore((state) => state.pendingPlacement !== null);
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const placeSelectedPlate = useGameStore((state) => state.placeSelectedPlate);
  const presentation = useGameStore((state) => state.presentation);
  const view = buildBoardView({ slots }, presentation);
  const clearEvents = presentation?.phase === "resolve" ? getPresentationStep(presentation)?.events ?? [] : [];
  const sceneSlots = view.slots.map((slot) => {
    const position = getBoardPosition(slot.row, slot.column);
    const projection = createObjectProjection(position);
    const hidden = view.hiddenSliceIndexes.get(slot.id);
    const available = !pending && !view.isAnimating && slot.plate === null && selectedPlateId !== null;
    const visibleCount = slot.plate === null ? 0 : slot.plate.slices.length - (hidden?.size ?? 0);
    const classNames = ["board-scene__plate"];
    if (view.clearingSlotIds.has(slot.id)) classNames.push("board-scene__plate--clearing");
    else if (view.arrivedSlotIds.has(slot.id)) classNames.push("board-scene__plate--arrived");
    else if (view.placedSlotId === slot.id) classNames.push("board-scene__plate--placed");
    return { slot, position, projection, hidden, available, visibleCount, className: classNames.join(" ") };
  });

  return (
    <section
      className={view.isAnimating ? "board board--animating" : "board"}
      aria-label="Cake board"
      aria-busy={pending || view.isAnimating}
      style={{
        "--clear-ms": `${STEP_TIMING.clearMs}ms`,
        "--board-aspect": BOARD_VIEWBOX.width / BOARD_VIEWBOX.height,
      } as CSSProperties}
    >
      <svg className="board-scene" viewBox={`0 0 ${BOARD_VIEWBOX.width} ${BOARD_VIEWBOX.height}`} aria-hidden="true">
        <defs>
          <linearGradient id="board-tabletop" x1="0" y1="0" x2=".25" y2="1">
            <stop stopColor="#fffaf1"/><stop offset="1" stopColor="#ffead9"/>
          </linearGradient>
          {enhancedGraphics && <filter id="board-table-shadow" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="5"/></filter>}
        </defs>
        <path d={boardPath} transform="translate(0 5)" fill="#a46d51" opacity={enhancedGraphics ? ".16" : ".08"} filter={enhancedGraphics ? "url(#board-table-shadow)" : undefined} strokeLinejoin="round"/>
        <path d={boardPath} fill="url(#board-tabletop)" stroke="#e6c6af" strokeWidth="5" strokeLinejoin="round"/>
        <path d={boardPath} fill="none" stroke="#fffdf6" strokeWidth="2" strokeLinejoin="round"/>
        {sceneSlots.slice().sort((left, right) => right.projection.anchor.depth - left.projection.anchor.depth).map(({ slot, projection, hidden, className }) => (
          <g key={slot.id} transform={objectTransform(projection)}>
            {slot.plate === null ? <PlateArt projection={projection} empty/> : (
              <g className={className}>
                <PlateScene
                  plate={slot.plate}
                  projection={projection}
                  rotationDegrees={view.plateRotations.get(slot.id) ?? 0}
                  animateRotation={presentation?.phase === "rotate" || presentation?.phase === "settle"}
                  hiddenSliceIndexes={hidden}
                  sectorMotion={view.sectorMotions.get(slot.id)}
                  motionBeatKey={presentation === null ? undefined : `${presentation.id}:${presentation.index}:${presentation.phase}`}
                  motionDurationMs={presentation === null ? undefined : getBeatDurationMs(presentation)}
                />
              </g>
            )}
          </g>
        ))}
        {view.flights.map((flight) => (
          <SliceFlight key={`flight:${presentation?.id ?? 0}:${view.stepIndex}:${flight.event.targetSlotId}:${flight.targetSectorIndex}`} flight={flight}/>
        ))}
        {clearEvents.map((event) => {
          if (event.type !== "clear") return null;
          const sceneSlot = sceneSlots.find(({ slot }) => slot.id === event.slotId);
          if (sceneSlot === undefined) return null;
          const point = projectBoard({ ...sceneSlot.position, z: 25 });
          return <text className="board-scene__reward" key={`reward:${presentation?.id}:${view.stepIndex}:${event.slotId}`} x={point.x} y={point.y} textAnchor="middle">+{event.score}</text>;
        })}
      </svg>
      {sceneSlots.map(({ slot, position, available, visibleCount }) => {
        const slotName = `row ${slot.row + 1}, column ${slot.column + 1}`;
        const label = slot.plate === null ? `Empty slot, ${slotName}` : `Slot, ${slotName}: ${visibleCount} cake slices`;
        return (
          <button
            key={slot.id}
            type="button"
            className="board-slot"
            style={getCellTarget(position)}
            disabled={!available}
            onClick={() => placeSelectedPlate(slot.id)}
            aria-label={label}
          />
        );
      })}
    </section>
  );
}
