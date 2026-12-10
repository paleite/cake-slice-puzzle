import { memo } from "react";

import trayDivider from "../assets/cake/tray-divider.svg";
import traySurface from "../assets/cake/tray-surface.svg";
import compatibleTraySurface from "../assets/cake/tray-surface-compatible.svg";
import flatCompatibleTraySurface from "../assets/cake/tray-surface-compatible-flat.svg";
import flatTraySurface from "../assets/cake/tray-surface-flat.svg";
import { diagnostics, enhancedGraphics } from "../lib/diagnostics";
import { buildTrayView } from "../presentation/hud-view";
import { useGameStore } from "../store/game-store";
import { Plate } from "./Plate";
import { useCommitCount } from "./use-commit-count";

const traySurfaceAsset = diagnostics.noGradients
  ? (enhancedGraphics ? flatTraySurface : flatCompatibleTraySurface)
  : (enhancedGraphics ? traySurface : compatibleTraySurface);

export const Tray = memo(function TrayComponent() {
  useCommitCount("Tray");
  const bombArmed = useGameStore((state) => state.bombArmed);
  const tray = useGameStore((state) => state.pendingPlacement?.startState.tray ?? state.game.tray);
  const placementQueue = useGameStore((state) => state.placementQueue);
  const selectedPlateId = useGameStore((state) => state.selectedPlateId);
  const selectPlate = useGameStore((state) => state.selectPlate);
  const presentation = useGameStore((state) => state.presentation);
  const view = buildTrayView({ tray }, presentation);

  return (
    <section className="tray" aria-label="Next plates">
      {diagnostics.profile === "legacy" && <img className="tray__surface" src={traySurfaceAsset} alt="" aria-hidden="true" draggable={false} />}
      <img className="tray__divider" src={trayDivider} alt="" aria-hidden="true" draggable={false} />
      <div className="tray__plates">
        {view.slots.map(({ id, plate }) => {
          const queueIndex = plate === null ? -1 : placementQueue.findIndex(command => command.plateId === plate.id);
          const reserved = queueIndex >= 0;
          return (
          <div className="tray-slot" key={id} aria-hidden={plate === null ? true : undefined}>
            {plate !== null && (
              <button
                type="button"
                key={plate.id}
                className={`tray-plate${!bombArmed && selectedPlateId === plate.id ? " tray-plate--selected" : ""}${reserved ? " tray-plate--queued" : ""}`}
                disabled={reserved}
                onClick={() => selectPlate(plate.id)}
                aria-pressed={!bombArmed && selectedPlateId === plate.id}
                aria-label={reserved ? `Queued plate ${queueIndex + 1}, ${plate.slices.length} slices` : `Select plate with ${plate.slices.length} slices`}
                data-plate-id={plate.id}
              >
                <Plate plate={plate} compact />
                {reserved && <span className="tray-plate__queue" aria-hidden="true">{queueIndex + 1}</span>}
              </button>
            )}
          </div>
        ); })}
      </div>
    </section>
  );
});
