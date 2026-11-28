import { GAME_CONFIG } from "../game/config";
import type { Plate as PlateType } from "../game/types";
import { CAKE_PLATE_ASSET } from "../presentation/cake-assets";
import { CAKE_CENTER, CAKE_HEIGHT, visibleSectors } from "../presentation/cake-geometry";
import { sortSlicesByType } from "../presentation/plate-geometry";
import { CakeBody } from "./CakeBody";
import { useCakeRotation } from "./use-cake-motion";

function Face({ medallion = false }: { medallion?: boolean }) {
  return (
    <>
      {medallion && <ellipse cx="0" cy="0" rx="12" ry="8" fill="#fff4dc" stroke="#5b3a2e" strokeWidth="0.8" />}
      <g fill="#5b3a2e">
        <ellipse cx="-5" cy="-2" rx="1.6" ry="2" />
        <ellipse cx="5" cy="-2" rx="1.6" ry="2" />
      </g>
      <g fill="#fff" opacity=".75">
        <circle cx="-5.5" cy="-3" r="0.5" />
        <circle cx="4.5" cy="-3" r="0.5" />
      </g>
      <path d="M-2 2.2 Q0 4.2 2 2.2" fill="none" stroke="#5b3a2e" strokeWidth="1" strokeLinecap="round" />
      <g fill="#e8848c" opacity=".6">
        <ellipse cx="-9" cy="1.6" rx="2.4" ry="1.2" />
        <ellipse cx="9" cy="1.6" rx="2.4" ry="1.2" />
      </g>
    </>
  );
}

export function Plate({
  plate,
  compact = false,
  rotationDegrees = 0,
  animateRotation = false,
  hiddenSliceIndexes,
}: {
  plate: PlateType;
  compact?: boolean;
  rotationDegrees?: number;
  animateRotation?: boolean;
  hiddenSliceIndexes?: ReadonlySet<number>;
}) {
  const sectors = visibleSectors(sortSlicesByType(plate.slices), hiddenSliceIndexes);
  const visibleSliceCount = sectors.filter((flavor) => flavor !== null).length;
  const displayRotation = useCakeRotation(rotationDegrees, animateRotation);
  const isFullCake = visibleSliceCount === GAME_CONFIG.plateCapacity;

  return (
    <div className={compact ? "plate plate--compact" : "plate"}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${visibleSliceCount} cake slices`}>
        <image href={CAKE_PLATE_ASSET} x="0" y="0" width="100" height="100" className="plate__art"/>
        <CakeBody sectors={sectors} rotation={displayRotation}/>
        {isFullCake && (
          <g aria-hidden="true" transform={`translate(${CAKE_CENTER.x} ${CAKE_CENTER.y - CAKE_HEIGHT}) scale(.62)`}>
            <Face medallion/>
          </g>
        )}
      </svg>
    </div>
  );
}
