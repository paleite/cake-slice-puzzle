import type { ReactNode } from "react";

import { ART_ORIGIN, BOARD_VIEWBOX } from "../presentation/camera";

/** Independent, bounded SVG root in the same board coordinate system.
 * The margins accommodate the plate, cake, lift, rewards and filter extents. */
export function SplitArt({ anchor, children, kind }: {
  anchor: Readonly<{ x: number; y: number }>;
  children: ReactNode;
  kind: "plate" | "flight" | "reward";
}) {
  const size = 160;
  const left = anchor.x - size / 2;
  const top = anchor.y - size / 2;
  return (
    <svg className="board-split-art" data-kind={kind} aria-hidden="true"
      viewBox={`${ART_ORIGIN.x - size / 2} ${ART_ORIGIN.y - size / 2} ${size} ${size}`}
      style={{
        left: `${left / BOARD_VIEWBOX.width * 100}%`,
        top: `${top / BOARD_VIEWBOX.height * 100}%`,
        width: `${size / BOARD_VIEWBOX.width * 100}%`,
        height: `${size / BOARD_VIEWBOX.height * 100}%`,
      }}>
      {children}
    </svg>
  );
}
