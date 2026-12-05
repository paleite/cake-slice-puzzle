import { useId } from "react";

import type { CakeTypeId } from "../game/types";
import { diagnostics, enhancedGraphics } from "../lib/diagnostics";
import { debugCount } from "../lib/performance-debug";
import type { CakeSector, SECTOR_COUNT } from "../presentation/cake-geometry";
import {
  CAKE_HEIGHT, CAKE_RADIUS, CREAM_BOTTOM, CREAM_TOP, createCakeGeometry,
  FROSTING_BOTTOM, positionedSectors, positionedSegments, sectorsTouch, visibleCutFaces, visibleOuterArcs,
} from "../presentation/cake-geometry";
import { CAKE_MATERIALS } from "../presentation/cake-materials";
import type { ObjectProjection } from "../presentation/camera";
import { CakeTopping } from "./CakeTopping";

// Each boundary is a fixed part of the cake, independent of its rotation.
const SECTOR_BOUNDARY_IDS = ["boundary-0", "boundary-60", "boundary-120", "boundary-180", "boundary-240", "boundary-300"] as const satisfies { readonly length: typeof SECTOR_COUNT };

type CakeBodyProps = Readonly<{
  sectors: readonly CakeSector[];
  rotation: number;
  projection: ObjectProjection;
  lift?: number;
  sectorOffsets?: readonly number[];
}>;

/** A fixed-camera extruded cake; the same body is used on plates and in flight. */
export function CakeBody({ sectors, rotation, projection, lift = 0, sectorOffsets }: CakeBodyProps) {
  debugCount("svg.cakeBuilds");
  const { arcPath, creamWallPath, cutPath, projectCakePoint, seamPath, sectorPath, wallPath } = createCakeGeometry(projection, lift);
  const groundGeometry = createCakeGeometry(projection);
  const uid = `cake-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const wedges = positionedSectors(sectors, rotation, sectorOffsets);
  const intervals = positionedSegments(wedges);
  const flavors = [...new Set(intervals.map((segment) => segment.flavor))];
  const fill = (flavor: CakeTypeId, material: "top" | "sponge" | "cream") => diagnostics.noGradients
    ? CAKE_MATERIALS[flavor][material === "top" ? "frosting" : material === "sponge" ? "spongeLight" : "cream"]
    : `url(#${uid}-${flavor}-${material})`;
  const crumbs = `url(#${uid}-crumbs)`;
  const cutFaces = visibleCutFaces(sectors, rotation, projection.cameraDirection, sectorOffsets);
  const toppings = wedges.map(({ flavor, index, start }) => {
    const point = projectCakePoint(start + 30, 26, CAKE_HEIGHT + 1);
    return { flavor, index, ...point };
  }).sort((left, right) => right.depth - left.depth);

  if (intervals.length === 0) { return null; }

  return (
    <g aria-hidden="true">
      <defs>
        {enhancedGraphics && (
          <filter id={`${uid}-contact`} filterUnits="userSpaceOnUse" x="-15" y="-15" width="130" height="140" colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={1.5 + lift * .12}/>
          </filter>
        )}
        {!diagnostics.noGradients && <radialGradient id={`${uid}-topping-shadow`}>
          <stop stopColor="#784139" stopOpacity=".32"/>
          <stop offset=".55" stopColor="#784139" stopOpacity=".2"/>
          <stop offset="1" stopColor="#784139" stopOpacity="0"/>
        </radialGradient>}
        {!diagnostics.noPatterns && <pattern id={`${uid}-crumbs`} width="9.3" height="7.1" patternUnits="userSpaceOnUse">
          <g fill="#77452f" opacity=".18">
            <ellipse cx="1.4" cy="2.1" rx=".45" ry=".31"/>
            <ellipse cx="6.3" cy="1.2" rx=".27" ry=".42"/>
            <ellipse cx="4.4" cy="5.1" rx=".53" ry=".36"/>
            <ellipse cx="8.2" cy="6.3" rx=".31" ry=".25"/>
          </g>
          <circle cx="2.2" cy="5.9" r=".3" fill="#fff2d2" opacity=".42"/>
        </pattern>}
        {!diagnostics.noGradients && flavors.map((flavor) => {
          const material = CAKE_MATERIALS[flavor];
          return (
            <g key={flavor}>
              <radialGradient id={`${uid}-${flavor}-top`} gradientUnits="userSpaceOnUse" cx="32" cy="22" r="76">
                <stop stopColor={material.light}/>
                <stop offset=".58" stopColor={material.frosting}/>
                <stop offset="1" stopColor={material.shade}/>
              </radialGradient>
              <linearGradient id={`${uid}-${flavor}-sponge`} gradientUnits="userSpaceOnUse" x1="12" y1="37" x2="88" y2="80">
                <stop stopColor={material.spongeLight}/>
                <stop offset="1" stopColor={material.spongeDark}/>
              </linearGradient>
              <linearGradient id={`${uid}-${flavor}-cream`} gradientUnits="userSpaceOnUse" x1="12" y1="41" x2="88" y2="80">
                <stop stopColor="#fffdf0"/>
                <stop offset=".5" stopColor={material.cream}/>
                <stop offset="1" stopColor="#e8c9a6"/>
              </linearGradient>
            </g>
          );
        })}
      </defs>
      {/* Shadows remain on the support plane when the cake rises. */}
      <g transform={`translate(1.2 ${1.5 + lift * .18})`} opacity={(enhancedGraphics ? .24 : .12) / (1 + lift * .14)} filter={enhancedGraphics ? `url(#${uid}-contact)` : undefined}>
        {intervals.map((interval) => <path key={interval.startIndex} d={groundGeometry.sectorPath(interval, 0)} fill="#81523d"/>)}
      </g>
      <g>
        {cutFaces.map(({ angle, flavor }) => (
          <g key={angle}>
            <path d={cutPath(angle, 0, CAKE_HEIGHT)} fill={fill(flavor, "sponge")}/>
            {!diagnostics.noPatterns && <path d={cutPath(angle, 0, CAKE_HEIGHT)} fill={crumbs}/>}
            <path d={cutPath(angle, CREAM_BOTTOM, CREAM_TOP, rotation)} fill={fill(flavor, "cream")}/>
            <path d={cutPath(angle, FROSTING_BOTTOM, CAKE_HEIGHT)} fill={CAKE_MATERIALS[flavor].shade}/>
            <path d={cutPath(angle, 0, CAKE_HEIGHT)} fill="#8b553d" opacity={.06 + .05 * Math.sin(angle * Math.PI / 180)}/>
            <path d={cutPath(angle, 0, CAKE_HEIGHT)} fill="none" stroke="#96684f" strokeWidth=".65" strokeLinejoin="round"/>
          </g>
        ))}
        {intervals.flatMap((interval) => visibleOuterArcs(interval, projection.cameraDirection).map((arc) => (
          <g key={`${interval.startIndex}-${arc.start}`}>
            <path d={wallPath(arc, 0, CAKE_HEIGHT)} fill={fill(interval.flavor, "sponge")}/>
            {!diagnostics.noPatterns && <path d={wallPath(arc, 0, CAKE_HEIGHT)} fill={crumbs}/>}
            <path d={creamWallPath(arc, rotation)} fill={fill(interval.flavor, "cream")}/>
            <path d={wallPath(arc, FROSTING_BOTTOM, CAKE_HEIGHT)} fill={CAKE_MATERIALS[interval.flavor].shade}/>
            <path d={wallPath(arc, 0, 1.4)} fill="#895337" opacity=".17"/>
            <path d={arcPath(arc.start, arc.end, CAKE_RADIUS, 0)} fill="none" stroke="#9d6f51" strokeWidth=".65"/>
          </g>
        )))}
        {intervals.map((interval) => {
          const material = CAKE_MATERIALS[interval.flavor];
          // Fixed, light-facing highlights on the top edge; they don't rotate with the cake.
          const highlights = [-360, 0, 360, 720].map((turn) => ({
            start: Math.max(interval.start, turn + 190),
            end: Math.min(interval.end, turn + 285),
          })).filter((arc) => arc.end - arc.start > 1e-7);
          return (
            <g key={interval.startIndex}>
              <path d={sectorPath(interval)} fill={fill(interval.flavor, "top")} stroke={material.seam} strokeWidth=".9" strokeLinejoin="round"/>
              {highlights.map((arc) => (
                <path key={arc.start} d={arcPath(arc.start, arc.end, CAKE_RADIUS - 1.8)} stroke="#fff9ee" strokeWidth="1.15" strokeLinecap="round" opacity=".48" fill="none"/>
              ))}
            </g>
          );
        })}
        {/* Same-flavor seams are shallow frosting grooves, not geometry or exposed walls. */}
        {wedges.map((wedge, position) => {
          const { flavor, index } = wedge;
          const previous = wedges[(position + wedges.length - 1) % wedges.length];
          if (previous.flavor !== flavor || !sectorsTouch(previous, wedge)) { return null; }
          const seamRotation = rotation + (sectorOffsets?.[index] ?? 0);
          return (
            <g key={SECTOR_BOUNDARY_IDS[index]} fill="none">
              <path d={seamPath(index, seamRotation, CAKE_HEIGHT - .45)} stroke="#fff6e8" strokeWidth=".45" opacity=".45"/>
              <path d={seamPath(index, seamRotation)} stroke={CAKE_MATERIALS[flavor].seam} strokeWidth=".65" opacity=".48"/>
            </g>
          );
        })}
        {toppings.map(({ flavor, index, x, y, scale }) => (
          <g key={index} transform={`translate(${x} ${y}) scale(${scale})`}><CakeTopping flavor={flavor} uid={uid}/></g>
        ))}
      </g>
    </g>
  );
}
