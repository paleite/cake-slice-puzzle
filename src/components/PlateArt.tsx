import { useId } from "react";
import { createCakeGeometry, visibleOuterArcs } from "../presentation/cake-geometry";
import { TABLE_HEIGHT, type ObjectProjection } from "../presentation/camera";

const PLATE_RADIUS = 46;
const FULL_CIRCLE = { start: 0, end: 360 } as const;

/** Ceramic geometry shares the camera and support plane with the cake. */
export function PlateArt({ projection, empty = false, available = false }: {
  projection: ObjectProjection;
  empty?: boolean;
  available?: boolean;
}) {
  const uid = `ceramic-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { sectorPath, wallPath, arcPath } = createCakeGeometry(projection);
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-edge`} x1="0" y1="0" x2=".2" y2="1">
          <stop stopColor="#fff5e7"/><stop offset="1" stopColor="#d2b29b"/>
        </linearGradient>
        <radialGradient id={`${uid}-ceramic`} cx=".32" cy=".18" r=".88">
          <stop stopColor="#fffefa"/><stop offset=".65" stopColor="#fff8ec"/><stop offset="1" stopColor="#f0d9c3"/>
        </radialGradient>
        <radialGradient id={`${uid}-dish`} cx=".36" cy=".25" r=".85">
          <stop stopColor="#fffdf4"/><stop offset="1" stopColor="#f9ecda"/>
        </radialGradient>
        <filter id={`${uid}-shadow`} x="-25%" y="-30%" width="150%" height="160%">
          <feGaussianBlur stdDeviation="2.3"/>
        </filter>
      </defs>
      {empty ? (
        <>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, PLATE_RADIUS)} fill={available ? "#fff8ed" : "#f4dfcc"} stroke={available ? "#e9ad9b" : "#e9cbb5"} strokeWidth={available ? 1.4 : .8} opacity={available ? .9 : .65}/>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, 40.5)} fill="#fffaf1" stroke="#ead3be" strokeWidth=".8" opacity=".75"/>
          <path d={`M${projection.project(-3, 0, TABLE_HEIGHT).x} ${projection.project(-3, 0, TABLE_HEIGHT).y} L${projection.project(3, 0, TABLE_HEIGHT).x} ${projection.project(3, 0, TABLE_HEIGHT).y} M${projection.project(0, -3, TABLE_HEIGHT).x} ${projection.project(0, -3, TABLE_HEIGHT).y} L${projection.project(0, 3, TABLE_HEIGHT).x} ${projection.project(0, 3, TABLE_HEIGHT).y}`} stroke="#be927b" strokeWidth="1.3" strokeLinecap="round" opacity=".65"/>
        </>
      ) : (
        <>
          <path d={sectorPath(FULL_CIRCLE, TABLE_HEIGHT, PLATE_RADIUS)} transform="translate(1.5 3)" fill="#8e5e43" opacity=".19" filter={`url(#${uid}-shadow)`}/>
          {visibleOuterArcs(FULL_CIRCLE, projection.cameraDirection, PLATE_RADIUS).map((arc) => (
            <path key={arc.start} d={wallPath(arc, TABLE_HEIGHT, 0, PLATE_RADIUS)} fill={`url(#${uid}-edge)`} stroke="#c3a58f" strokeWidth=".75"/>
          ))}
          <path d={sectorPath(FULL_CIRCLE, 0, PLATE_RADIUS)} fill={`url(#${uid}-ceramic)`} stroke="#c5ab96" strokeWidth=".85"/>
          <path d={sectorPath(FULL_CIRCLE, 0, 40.5)} fill={`url(#${uid}-dish)`} stroke="#e8d0ba" strokeWidth=".8"/>
          <path d={arcPath(192, 283, 43, 0)} fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".85"/>
        </>
      )}
    </g>
  );
}
