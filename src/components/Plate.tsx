import { memo } from "react";
import { GAME_CONFIG } from "../game/config";
import { isCompletePlate } from "../game/completion";
import type { Plate as PlateType } from "../game/types";
import { CAKE_HEIGHT, visibleSectors } from "../presentation/cake-geometry";
import { CENTER_WORLD_POSITION, createObjectProjection, type ObjectProjection } from "../presentation/camera";
import { sortSlicesByType } from "../presentation/plate-geometry";
import { CakeBody } from "./CakeBody";
import { COMPLETION_FACE_SHAPES } from "../presentation/cake-details";
import { SvgArtShapes } from "./SvgArtShapes";
import { PlateArt } from "./PlateArt";
import { useCakeRotation, useSectorMotionProgress } from "./use-cake-motion";
import { interpolateSectorOffsets, type SectorMotion } from "../presentation/sector-motion";

type PlateSceneProps = Readonly<{
  plate: PlateType;
  projection: ObjectProjection;
  rotationDegrees?: number;
  animateRotation?: boolean;
  hiddenSliceIndexes?: ReadonlySet<number>;
  sectorMotion?: SectorMotion;
  motionBeatKey?: string;
  motionDurationMs?: number;
}>;

export function PlateScene({ plate, projection, rotationDegrees = 0, animateRotation = false, hiddenSliceIndexes, sectorMotion, motionBeatKey, motionDurationMs = 1 }: PlateSceneProps) {
  const sectors = visibleSectors(sortSlicesByType(plate.slices), hiddenSliceIndexes);
  const visibleSliceCount = sectors.filter((flavor) => flavor !== null).length;
  const displayRotation = useCakeRotation(rotationDegrees, animateRotation);
  const motionProgress = useSectorMotionProgress(sectorMotion === undefined ? undefined : motionBeatKey, motionDurationMs);
  const sectorOffsets = sectorMotion === undefined ? undefined : interpolateSectorOffsets(sectorMotion, motionProgress);
  const showCompletionFace = visibleSliceCount === GAME_CONFIG.plateCapacity && isCompletePlate(plate);
  const facePoint = projection.project(0, 0, CAKE_HEIGHT);

  return (
    <>
      <PlateArt projection={projection}/>
      <CakeBody sectors={sectors} rotation={displayRotation} projection={projection} sectorOffsets={sectorOffsets}/>
      {showCompletionFace && (
        <g className="cake-completion-face" aria-hidden="true" transform={`translate(${facePoint.x} ${facePoint.y}) scale(${.62 * facePoint.scale})`}>
          <SvgArtShapes shapes={COMPLETION_FACE_SHAPES}/>
        </g>
      )}
    </>
  );
}

// Tray and game-over art use a standalone view centered on the same camera.
const previewProjection = createObjectProjection(CENTER_WORLD_POSITION);

export const Plate = memo(function Plate({ plate, compact = false }: { plate: PlateType; compact?: boolean }) {
  return (
    <div className={compact ? "plate plate--compact" : "plate"}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${plate.slices.length} cake slices`}>
        <PlateScene plate={plate} projection={previewProjection}/>
      </svg>
    </div>
  );
});
