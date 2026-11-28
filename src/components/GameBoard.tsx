import type { CSSProperties } from "react";
import { CAKE_PLATE_ASSET } from "../presentation/cake-assets";
import { buildBoardView } from "../presentation/board-view";
import { getPresentationStep } from "../presentation/model";
import { STEP_TIMING } from "../presentation/timing";
import { useGameStore } from "../store/game-store";
import { Plate } from "./Plate";
import { SliceFlight } from "./SliceFlight";

export function GameBoard() {
  const slots = useGameStore((state) => state.game.slots);
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const placeSelectedPlate = useGameStore((state) => state.placeSelectedPlate);
  const presentation = useGameStore((state) => state.presentation);

  const view = buildBoardView({ slots }, presentation);
  const clearEvents = presentation?.phase === "resolve"
    ? getPresentationStep(presentation)?.events ?? []
    : [];

  return (
    <section
      className={view.isAnimating ? "board board--animating" : "board"}
      aria-label="Cake board"
      aria-busy={view.isAnimating}
      style={{
        "--rotate-ms": `${STEP_TIMING.rotateMs}ms`,
        "--flight-ms": `${STEP_TIMING.transferMs}ms`,
        "--clear-ms": `${STEP_TIMING.clearMs}ms`,
      } as CSSProperties}
    >
      {view.slots.map((slot) => {
        const classNames = ["board-slot", `board-slot--${slot.id}`];
        if (slot.plate === null) classNames.push("board-slot--empty");
        if (!view.isAnimating && slot.plate === null && selectedPlateId !== null) classNames.push("board-slot--available");
        if (view.clearingSlotIds.has(slot.id)) classNames.push("board-slot--clearing");
        if (view.arrivedSlotIds.has(slot.id)) classNames.push("board-slot--arrived");
        if (view.placedSlotId === slot.id) classNames.push("board-slot--placed");
        if (view.plateRotations.has(slot.id)) classNames.push("board-slot--rotating");

        const slotName = `row ${slot.row + 1}, column ${slot.column + 1}`;
        const hiddenSliceIndexes = view.hiddenSliceIndexes.get(slot.id);
        const visibleSliceCount = slot.plate === null
          ? 0
          : slot.plate.slices.length - (hiddenSliceIndexes?.size ?? 0);
        const label = slot.plate === null
          ? `Empty slot, ${slotName}`
          : `Slot, ${slotName}: ${visibleSliceCount} cake slices`;

        return (
          <button
            key={slot.id}
            type="button"
            className={classNames.join(" ")}
            disabled={slot.plate !== null || selectedPlateId === null || view.isAnimating}
            onClick={() => placeSelectedPlate(slot.id)}
            aria-label={label}
          >
            {slot.plate !== null
              ? (
                <Plate
                  plate={slot.plate}
                  rotationDegrees={view.plateRotations.get(slot.id) ?? 0}
                  animateRotation={presentation?.phase === "rotate" || presentation?.phase === "settle"}
                  hiddenSliceIndexes={hiddenSliceIndexes}
                />
              )
              : (
                <>
                  <img src={CAKE_PLATE_ASSET} className="board-slot__ghost" alt="" aria-hidden="true" draggable={false} />
                  <span className="board-slot__empty" aria-hidden="true">+</span>
                </>
              )}
            {clearEvents.map((event, index) => event.type === "clear" && event.slotId === slot.id ? (
              <span className="board-slot__reward" key={`${presentation?.id}-${view.stepIndex}-${index}`} aria-hidden="true">+{event.score}</span>
            ) : null)}
          </button>
        );
      })}

      <div className="board__animations" aria-hidden="true">
        {view.flights.map((flight, index) => (
          <SliceFlight
            key={`${presentation?.id ?? 0}-${view.stepIndex}-${index}`}
            flight={flight}
          />
        ))}
      </div>
    </section>
  );
}
