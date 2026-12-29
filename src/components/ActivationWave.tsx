import type { CSSProperties } from "react";

import type { ResolutionRequest } from "../game/resolution-request";
import { buildActivationEdges, buildActivationWave, buildPotentialActivationWave } from "../presentation/activation-wave";
import { CAKE_MATERIALS } from "../presentation/cake-materials";
import { BOARD_VIEWBOX, getSlotWorldPosition, projectBoard } from "../presentation/camera";
import type { Presentation } from "../presentation/model";
import { useCommitCount } from "./use-commit-count";

export function ActivationWave({ presentation, pending }: { presentation: Presentation | null; pending?: ResolutionRequest }) {
  useCommitCount("ActivationWave");
  const marks = pending === undefined ? buildActivationWave(presentation) : buildPotentialActivationWave(pending);
  if (marks.length === 0) { return null; }
  const edges = buildActivationEdges(marks);
  return (
    <div className="activation-wave" aria-hidden="true" data-phase={presentation?.phase ?? "pending"}>
      {edges.length > 0 && (
        <svg className="activation-wave__edges" viewBox={`0 0 ${BOARD_VIEWBOX.width} ${BOARD_VIEWBOX.height}`}>
          {edges.map((edge) => {
            const from = projectBoard({ ...getSlotWorldPosition(edge.from), z: 0 });
            const to = projectBoard({ ...getSlotWorldPosition(edge.to), z: 0 });
            return <line key={`${edge.flavor}:${edge.from}:${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y}
              pathLength={1} stroke={CAKE_MATERIALS[edge.flavor].seam}
              style={{ animationDelay: `${edge.delayMs}ms`, animationDuration: `${edge.durationMs}ms` }}/>;
          })}
        </svg>
      )}
      {marks.map((mark, index) => {
        const position = getSlotWorldPosition(mark.slotId);
        const center = projectBoard({ ...position, z: 0 });
        const left = projectBoard({ x: position.x - 49, y: position.y, z: 0 });
        const right = projectBoard({ x: position.x + 49, y: position.y, z: 0 });
        const top = projectBoard({ x: position.x, y: position.y - 49, z: 0 });
        const bottom = projectBoard({ x: position.x, y: position.y + 49, z: 0 });
        const count = marks.filter((other) => other.slotId === mark.slotId).length;
        const lane = marks.slice(0, index).filter((other) => other.slotId === mark.slotId).length;
        const spread = 1 + (lane - (count - 1) / 2) * .055;
        return <span key={`${mark.slotId}:${mark.flavor}`} className="activation-wave__ring"
          data-slot={mark.slotId} data-flavor={mark.flavor} data-distance={mark.distance}
          style={{
            left: `${center.x / BOARD_VIEWBOX.width * 100}%`,
            top: `${center.y / BOARD_VIEWBOX.height * 100}%`,
            width: `${(right.x - left.x) * spread / BOARD_VIEWBOX.width * 100}%`,
            height: `${(bottom.y - top.y) * spread / BOARD_VIEWBOX.height * 100}%`,
            "--activation-color": CAKE_MATERIALS[mark.flavor].seam,
            animationDelay: `${mark.delayMs}ms`,
            animationDuration: `${mark.durationMs}ms`,
          } as CSSProperties}/>;
      })}
    </div>
  );
}
