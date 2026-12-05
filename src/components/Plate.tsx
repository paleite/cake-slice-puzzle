import { memo } from "react";

import type { Plate as PlateType } from "../game/types";
import { diagnostics } from "../lib/diagnostics";
import { platePreviewSource, previewProjection } from "./plate-preview-source";
import { PlateScene } from "./PlateScene";
import { useCommitCount } from "./use-commit-count";

export const Plate = memo(function PlateComponent({ plate, compact = false }: { plate: PlateType; compact?: boolean }) {
  useCommitCount("Plate");
  return (
    <div className={compact ? "plate plate--compact" : "plate"}>
      {diagnostics.profile === "stable" ? <img src={platePreviewSource(plate)} alt={`${plate.slices.length} cake slices`} draggable={false}/> : <svg viewBox="0 0 100 100" role="img" aria-label={`${plate.slices.length} cake slices`}>
        <PlateScene plate={plate} projection={previewProjection}/>
      </svg>}
    </div>
  );
});
