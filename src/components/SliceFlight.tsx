import type { SliceFlightView } from "../presentation/board-view";
import { visibleSectors } from "../presentation/cake-geometry";
import { createObjectProjection, interpolateWorldPosition, objectTransform } from "../presentation/camera";
import { prefersReducedMotion } from "../presentation/motion";
import { STEP_TIMING } from "../presentation/timing";
import { flightEase, flightLift } from "../presentation/flight-motion";
import { CakeBody } from "./CakeBody";
import { useFlightProgress } from "./use-cake-motion";
import { SplitArt } from "./SplitArt";

export function SliceFlight({ flight, split = false }: { flight: SliceFlightView; split?: boolean }) {
  const { event, from, to, spinFrom, spinTo } = flight;
  const progress = useFlightProgress(STEP_TIMING.transferMs);
  const reduced = prefersReducedMotion();
  const eased = reduced ? 1 : flightEase(progress);
  const position = interpolateWorldPosition(from, to, eased);
  const projection = createObjectProjection(position);
  const rotation = spinFrom + (spinTo - spinFrom) * eased;
  const lift = reduced ? 0 : flightLift(progress);
  const art = <CakeBody sectors={visibleSectors([{ cakeTypeId: event.cakeTypeId }])} rotation={rotation} projection={projection} lift={lift}/>;
  return split
    ? <SplitArt anchor={projection.anchor} kind="flight">{art}</SplitArt>
    : <g transform={objectTransform(projection)} aria-hidden="true">{art}</g>;
}
