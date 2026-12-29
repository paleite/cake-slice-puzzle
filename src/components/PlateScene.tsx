import { isCompletePlate } from "../game/completion";
import { GAME_CONFIG } from "../game/config";
import type { Plate as PlateType } from "../game/types";
import { COMPLETION_FACE_SHAPES } from "../presentation/cake-details";
import { CAKE_HEIGHT, visibleSectors } from "../presentation/cake-geometry";
import type { ObjectProjection } from "../presentation/camera";
import { sortSlicesByType } from "../presentation/plate-geometry";
import { interpolateSectorOffsets, type SectorMotion } from "../presentation/sector-motion";
import { CakeBody } from "./CakeBody";
import { PlateArt } from "./PlateArt";
import { SvgArtShapes } from "./SvgArtShapes";
import { useCakeRotation, useSectorMotionProgress } from "./use-cake-motion";
import { useCommitCount } from "./use-commit-count";

type PlateSceneProps = Readonly<{
  plate: PlateType;
  projection: ObjectProjection;
  rotationDegrees?: number;
  animateRotation?: boolean;
  hiddenSliceIndexes?: ReadonlySet<number>;
  sectorMotion?: SectorMotion;
  motionBeatKey?: string;
  motionDurationMs?: number;
  rotationDurationMs?: number;
}>;

export function PlateScene({ plate, projection, rotationDegrees = 0, animateRotation = false, hiddenSliceIndexes, sectorMotion, motionBeatKey, motionDurationMs = 1, rotationDurationMs }: PlateSceneProps) {
  useCommitCount("PlateScene");
  const sectors = visibleSectors(sortSlicesByType(plate.slices), hiddenSliceIndexes);
  const visibleSliceCount = sectors.filter((flavor) => flavor !== null).length;
  const displayRotation = useCakeRotation(rotationDegrees, animateRotation, rotationDurationMs);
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
