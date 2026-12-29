import type { CSSProperties } from "react";

import { SLOT_LAYOUT } from "../game/geometry";
import type { SlotId } from "../game/types";
import { getBoardPosition, getCellTarget, getSlotWorldPosition, projectBoard } from "../presentation/camera";
import { getEffectDensity } from "../presentation/effects";
import { effectRandom } from "../presentation/pixi-effects";

type Blast = Readonly<{ id: number; anchorSlotId: SlotId; slotIds: readonly SlotId[] }>;

const SLOT_TARGETS = new Map(SLOT_LAYOUT.map((slot) => {
  const { left, top, width, height } = getCellTarget(getBoardPosition(slot.row, slot.column));
  return [slot.id, { left, top, width, height }] as const;
}));

const CRUMB_COLORS = ["#ffc270", "#ed9e57", "#fff5ca", "#ec8596", "#d77e99"] as const;

function cellCenter(slotId: SlotId): Readonly<{ x: number; y: number }> {
  const point = projectBoard({ ...getSlotWorldPosition(slotId), z: 12 });
  return { x: point.x, y: point.y };
}

export function BombBlast({ blast, viewBox }: { blast: Blast; viewBox: Readonly<{ width: number; height: number }> }) {
  const density = getEffectDensity();
  if (density === "off") { return null; }
  const anchor = SLOT_TARGETS.get(blast.anchorSlotId);
  if (anchor === undefined) { return null; }
  const targetIds = [...new Set([blast.anchorSlotId, ...blast.slotIds])];
  const anchorPoint = cellCenter(blast.anchorSlotId);
  const crumbCount = density === "compact" ? 3 : 6;

  return (
    <div className="bomb-blast-layer" aria-hidden="true" data-density={density}>
      <span className="bomb-charge" style={anchor}/>
      <svg className="bomb-rays" viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}>
        {targetIds.filter((slotId) => slotId !== blast.anchorSlotId).map((slotId, index) => {
          const target = cellCenter(slotId);
          return <line key={slotId} x1={anchorPoint.x} y1={anchorPoint.y} x2={target.x} y2={target.y}
            pathLength={1} style={{ animationDelay: `${90 + index * 18}ms` }}/>;
        })}
      </svg>
      {targetIds.map((slotId, index) => {
        const target = SLOT_TARGETS.get(slotId);
        if (target === undefined) { return null; }
        const delay = slotId === blast.anchorSlotId ? 0 : 160 + index * 24;
        return (
          <span key={`${blast.id}:${slotId}`} className={`bomb-blast${slotId === blast.anchorSlotId ? " bomb-blast--anchor" : ""}`}
            style={{ ...target, "--bomb-delay": `${delay}ms` } as CSSProperties}>
            {Array.from({ length: crumbCount }, (_, crumbIndex) => {
              const angle = effectRandom(blast.id * 131 + index, crumbIndex, 3) * Math.PI * 2;
              const speed = 18 + effectRandom(blast.id * 131 + index, crumbIndex, 4) * 26;
              const size = 4 + effectRandom(blast.id * 131 + index, crumbIndex, 5) * 4;
              return <span key={crumbIndex} className="bomb-blast__crumb" style={{
                "--dx": `${Math.cos(angle) * speed}px`,
                "--dy": `${Math.sin(angle) * speed * .7 + 10}px`,
                "--size": `${size}px`,
                "--crumb-color": CRUMB_COLORS[crumbIndex % CRUMB_COLORS.length],
              } as CSSProperties}/>;
            })}
          </span>
        );
      })}
    </div>
  );
}
