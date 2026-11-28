import trayDivider from "../assets/cake/tray-divider.svg";
import traySurface from "../assets/cake/tray-surface.svg";
import { buildTrayView } from "../presentation/hud-view";
import { useGameStore } from "../store/game-store";
import { Plate } from "./Plate";

export function Tray() {
  const tray = useGameStore((state) => state.game.tray);
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const selectPlate = useGameStore((state) => state.selectPlate);
  const presentation = useGameStore((state) => state.presentation);
  const view = buildTrayView({ tray }, presentation);

  return (
    <section className="tray" aria-label="Next plates">
      <img className="tray__surface" src={traySurface} alt="" aria-hidden="true" draggable={false} />
      <img className="tray__divider" src={trayDivider} alt="" aria-hidden="true" draggable={false} />
      <div className="tray__plates">
        {view.slots.map((plate, index) => (
          <div className="tray-slot" key={index} aria-hidden={plate === null ? true : undefined}>
            {plate !== null && (
              <button
                type="button"
                key={plate.id}
                className={`tray-plate${selectedPlateId === plate.id ? " tray-plate--selected" : ""}`}
                onClick={() => selectPlate(plate.id)}
                aria-pressed={selectedPlateId === plate.id}
                aria-label={`Select plate with ${plate.slices.length} slices`}
              >
                <Plate plate={plate} compact />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
