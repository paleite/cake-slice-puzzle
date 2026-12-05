import { memo, useId } from "react";
import { debugCount } from "../lib/performance-debug";
import { diagnostics, enhancedGraphics } from "../lib/diagnostics";
import { createCakeGeometry, visibleOuterArcs } from "../presentation/cake-geometry";
import { TABLE_HEIGHT, type ObjectProjection } from "../presentation/camera";

const PLATE_RADIUS = 46;
const FULL_CIRCLE = { start: 0, end: 360 } as const;

/** Ceramic geometry shares the camera and support plane with the cake. */
export const PlateArt = memo(function PlateArtComponent({ projection, empty = false }: {
  projection: ObjectProjection;
  empty?: boolean;
}) {
  debugCount("svg.plateBuilds");
  const uid = `ceramic-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { sectorPath, wallPath, arcPath } = createCakeGeometry(projection);
  return (
    <g aria-hidden="true">
      <defs>
        {!diagnostics.noGradients && <>
        <linearGradient id={`${uid}-edge`} x1="0" y1="0" x2=".2" y2="1">
          <stop stopColor="#fff5e7"/><stop offset="1" stopColor="#d2b29b"/>
        </linearGradient>
        <radialGradient id={`${uid}-ceramic`} cx=".32" cy=".18" r=".88">
          <stop stopColor="#fffefa"/><stop offset=".65" stopColor="#fff8ec"/><stop offset="1" stopColor="#f0d9c3"/>
        </radialGradient>
        <radialGradient id={`${uid}-dish`} cx=".36" cy=".25" r=".85">
          <stop stopColor="#fffdf4"/><stop offset="1" stopColor="#f9ecda"/>
        </radialGradient>
        </>}
        {enhancedGraphics && !empty && (
          <filter id={`${uid}-shadow`} x="-25%" y="-30%" width="150%" height="160%">
            <feGaussianBlur stdDeviation="2.3"/>
          </filter>
        )}
      </defs>
      {empty ? (
        <>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, PLATE_RADIUS)} fill="#fff8ed" stroke="#e9ad9b" strokeWidth="1.4" opacity=".9"/>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, 40.5)} fill="#fffaf1" stroke="#ead3be" strokeWidth=".8" opacity=".75"/>
        </>
      ) : (
        <>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, PLATE_RADIUS)} transform="translate(1.5 3)" fill="#8e5e43" opacity={enhancedGraphics ? ".19" : ".10"} filter={enhancedGraphics ? `url(#${uid}-shadow)` : undefined}/>
          {visibleOuterArcs(FULL_CIRCLE, projection.cameraDirection, PLATE_RADIUS).map((arc) => (
            <path key={arc.start} d={wallPath(arc, TABLE_HEIGHT, 0, PLATE_RADIUS)} fill={diagnostics.noGradients ? "#e1c8af" : `url(#${uid}-edge)`} stroke="#c3a58f" strokeWidth=".75"/>
          ))}
          <path d={sectorPath(FULL_CIRCLE, 0, PLATE_RADIUS)} fill={diagnostics.noGradients ? "#fff8ec" : `url(#${uid}-ceramic)`} stroke="#c5ab96" strokeWidth=".85"/>
          <path d={sectorPath(FULL_CIRCLE, 0, 40.5)} fill={diagnostics.noGradients ? "#fff5e7" : `url(#${uid}-dish)`} stroke="#e8d0ba" strokeWidth=".8"/>
          <path d={arcPath(192, 283, 43, 0)} fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".85"/>
        </>
      )}
    </g>
  );
});
