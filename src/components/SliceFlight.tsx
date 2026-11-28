import type { CSSProperties } from "react";
import type { SliceFlightView } from "../presentation/board-view";
import { visibleSectors } from "../presentation/cake-geometry";
import { STEP_TIMING } from "../presentation/timing";
import { CakeBody } from "./CakeBody";
import { useFlightProgress } from "./use-cake-motion";

export function SliceFlight({ flight }: { flight: SliceFlightView }) {
  const { event, from, to, spinFrom, spinTo } = flight;
  const progress = useFlightProgress(STEP_TIMING.transferMs);
  const eased = progress * progress * (3 - 2 * progress);
  const rotation = spinFrom + (spinTo - spinFrom) * eased;
  const lift = 7 * Math.sin(progress * Math.PI);
  return (
    <svg
      className="slice-flight"
      viewBox="0 0 100 100"
      aria-hidden="true"
      style={{
        "--from-x": `${from.x}%`,
        "--from-y": `${from.y}%`,
        "--to-x": `${to.x}%`,
        "--to-y": `${to.y}%`,
      } as CSSProperties}
    >
      <CakeBody sectors={visibleSectors([{ cakeTypeId: event.cakeTypeId }])} rotation={rotation} lift={lift}/>
    </svg>
  );
}
