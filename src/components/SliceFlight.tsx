import type { SliceFlightView } from "../presentation/board-view";
import { visibleSectors } from "../presentation/cake-geometry";
import { createObjectProjection, getSlotWorldPosition, interpolateWorldPosition, objectTransform } from "../presentation/camera";
import { prefersReducedMotion } from "../presentation/motion";
import { STEP_TIMING } from "../presentation/timing";
import { CakeBody } from "./CakeBody";
import { useFlightProgress } from "./use-cake-motion";

export function SliceFlight({ flight }: { flight: SliceFlightView }) {
  const { event, spinFrom, spinTo } = flight;
  const progress = useFlightProgress(STEP_TIMING.transferMs);
  const reduced = prefersReducedMotion();
  const eased = reduced ? 1 : progress * progress * (3 - 2 * progress);
  const position = interpolateWorldPosition(getSlotWorldPosition(event.sourceSlotId), getSlotWorldPosition(event.targetSlotId), eased);
  const projection = createObjectProjection(position);
  const rotation = spinFrom + (spinTo - spinFrom) * eased;
  const lift = reduced ? 0 : 12 * Math.sin(progress * Math.PI);
  return (
    <g transform={objectTransform(projection)} aria-hidden="true">
      <CakeBody sectors={visibleSectors([{ cakeTypeId: event.cakeTypeId }])} rotation={rotation} projection={projection} lift={lift}/>
    </g>
  );
}
