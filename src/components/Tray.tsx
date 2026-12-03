import { memo } from "react";
import trayDivider from "../assets/cake/tray-divider.svg";
import traySurface from "../assets/cake/tray-surface.svg";
import compatibleTraySurface from "../assets/cake/tray-surface-compatible.svg";
import flatTraySurface from "../assets/cake/tray-surface-flat.svg";
import flatCompatibleTraySurface from "../assets/cake/tray-surface-compatible-flat.svg";
import { diagnostics, enhancedGraphics } from "../lib/diagnostics";


import { buildTrayView } from "../presentation/hud-view";
import { useGameStore } from "../store/game-store";
import { Plate } from "./Plate";

const traySurfaceAsset = diagnostics.noGradients
  ? (enhancedGraphics ? flatTraySurface : flatCompatibleTraySurface)
  : (enhancedGraphics ? traySurface : compatibleTraySurface);

export const Tray = memo(function Tray() {
  const tray = useGameStore((state) => state.pendingPlacement?.startState.tray ?? state.game.tray);
  const pending = useGameStore((state) => state.pendingPlacement !== null);
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const selectPlate = useGameStore((state) => state.selectPlate);
  const presentation = useGameStore((state) => state.presentation);
  const view = buildTrayView({ tray }, presentation);

  return (
    <section className="tray" aria-label="Next plates">
      {diagnostics.profile === "legacy" && <img className="tray__surface" src={traySurfaceAsset} alt="" aria-hidden="true" draggable={false} />}
      <img className="tray__divider" src={trayDivider} alt="" aria-hidden="true" draggable={false} />
      <div className="tray__plates">
        {view.slots.map(({ id, plate }) => (
          <div className="tray-slot" key={id} aria-hidden={plate === null ? true : undefined}>
            {plate !== null && (
              <button
                type="button"
                key={plate.id}
                className={`tray-plate${selectedPlateId === plate.id ? " tray-plate--selected" : ""}`}
                disabled={pending}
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
});
