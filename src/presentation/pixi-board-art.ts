import { Graphics } from "pixi.js";
import { ART_ORIGIN, createObjectProjection, getBoardPosition, interpolateWorldPosition, type ObjectProjection } from "../presentation/camera";
import { boardPath } from "../presentation/board-tabletop";
import type { BoardView } from "../presentation/board-view";
import {
  CAKE_HEIGHT, CAKE_RADIUS, CREAM_BOTTOM, CREAM_TOP, FROSTING_BOTTOM, createCakeGeometry,
  positionedSectors, positionedSegments, visibleCutFaces, visibleOuterArcs, visibleSectors,
  sectorsTouch, type CakeSector,
} from "../presentation/cake-geometry";
import { CAKE_MATERIALS } from "../presentation/cake-materials";
import { getRotationDelta, sortSlicesByType } from "../presentation/plate-geometry";
import { interpolateSectorOffsets } from "../presentation/sector-motion";
import type { Presentation } from "../presentation/model";
import type { SlotId } from "../game/types";
import { STEP_TIMING } from "../presentation/timing";

type Paint = Readonly<{ color: string; alpha?: number }>;

/** The shared geometry emits only M/L/Z polylines, not arbitrary SVG.
 * Submit their actual projected vertices to Pixi; no SVG DOM, image or rasterization. */
function path(graphics: Graphics, data: string, fill?: Paint, stroke?: Paint & { width: number }): void {
  const closed = data.trimEnd().endsWith("Z");
  const coordinates = data.replace(/[MLZ]/g, " ").trim().split(/\s+/).map(Number);
  graphics.poly(coordinates, closed);
  if (fill !== undefined) graphics.fill(fill);
  if (stroke !== undefined) graphics.stroke(stroke);
}

const FULL_CIRCLE = { start: 0, end: 360 };
const PLATE_RADIUS = 46;

function plate(graphics: Graphics, projection: ObjectProjection, empty: boolean): void {
  const geometry = createCakeGeometry(projection);
  if (empty) {
    path(graphics, geometry.sectorPath(FULL_CIRCLE, -4, PLATE_RADIUS), { color: "#fff8ed" }, { color: "#e9ad9b", width: 1.4 });
    path(graphics, geometry.sectorPath(FULL_CIRCLE, -4, 40.5), { color: "#fffaf1" }, { color: "#ead3be", width: .8 });
    return;
  }
  for (const arc of visibleOuterArcs(FULL_CIRCLE, projection.cameraDirection, PLATE_RADIUS)) {
    path(graphics, geometry.wallPath(arc, -4, 0, PLATE_RADIUS), { color: "#d8b99e" }, { color: "#c3a58f", width: .75 });
  }
  path(graphics, geometry.sectorPath(FULL_CIRCLE, 0, PLATE_RADIUS), { color: "#fff8ec" }, { color: "#c5ab96", width: .85 });
  path(graphics, geometry.sectorPath(FULL_CIRCLE, 0, 40.5), { color: "#fff5e7" }, { color: "#e8d0ba", width: .8 });
}

function cake(graphics: Graphics, projection: ObjectProjection, sectors: readonly CakeSector[], rotation: number, offsets?: readonly number[], lift = 0): void {
  const geometry = createCakeGeometry(projection, lift);
  const wedges = positionedSectors(sectors, rotation, offsets);
  const intervals = positionedSegments(wedges);
  for (const { angle, flavor } of visibleCutFaces(sectors, rotation, projection.cameraDirection, offsets)) {
    const material = CAKE_MATERIALS[flavor];
    path(graphics, geometry.cutPath(angle, 0, CAKE_HEIGHT), { color: material.spongeLight }, { color: "#96684f", width: .65 });
    path(graphics, geometry.cutPath(angle, CREAM_BOTTOM, CREAM_TOP, rotation), { color: material.cream });
    path(graphics, geometry.cutPath(angle, FROSTING_BOTTOM, CAKE_HEIGHT), { color: material.shade });
  }
  for (const interval of intervals) {
    const material = CAKE_MATERIALS[interval.flavor];
    for (const arc of visibleOuterArcs(interval, projection.cameraDirection)) {
      path(graphics, geometry.wallPath(arc, 0, CAKE_HEIGHT), { color: material.spongeDark });
      path(graphics, geometry.creamWallPath(arc, rotation), { color: material.cream });
      path(graphics, geometry.wallPath(arc, FROSTING_BOTTOM, CAKE_HEIGHT), { color: material.shade });
      path(graphics, geometry.arcPath(arc.start, arc.end, CAKE_RADIUS, 0), undefined, { color: "#9d6f51", width: .65 });
    }
  }
  for (const interval of intervals) {
    const material = CAKE_MATERIALS[interval.flavor];
    path(graphics, geometry.sectorPath(interval), { color: material.frosting }, { color: material.seam, width: .9 });
  }
  for (const [index, wedge] of wedges.entries()) {
    const previous = wedges[(index + wedges.length - 1) % wedges.length];
    const material = CAKE_MATERIALS[wedge.flavor];
    if (previous.flavor === wedge.flavor && sectorsTouch(previous, wedge)) {
      path(graphics, geometry.seamPath(wedge.index, rotation + (offsets?.[wedge.index] ?? 0)), undefined, { color: material.seam, width: .65, alpha: .48 });
    }
    const topping = geometry.projectCakePoint(wedge.start + 30, 26, CAKE_HEIGHT + 1);
    graphics.circle(topping.x, topping.y, 4 * topping.scale).fill(material.shade);
    graphics.circle(topping.x - topping.scale, topping.y - topping.scale, 1.4 * topping.scale).fill(material.light);
  }
}

/** Convert local projected art into board coordinates directly. */
function boardProjection(projection: ObjectProjection): ObjectProjection {
  return {
    ...projection,
    project(x, y, z) {
      const point = projection.project(x, y, z);
      return { ...point, x: point.x + projection.anchor.x - ART_ORIGIN.x, y: point.y + projection.anchor.y - ART_ORIGIN.y };
    },
  };
}

const ease = (progress: number) => progress * progress * (3 - 2 * progress);

/** Diagnostic renderer: solid vector primitives, one graphics context,
 * same geometry and transfer presentation, no filter/pattern/gradient effects. */
export function drawPixiBoard(
  graphics: Graphics,
  view: BoardView,
  presentation: Presentation | null,
  elapsedMs: number,
  durationMs: number,
  previousRotations: ReadonlyMap<SlotId, number>,
): void {
  graphics.clear();
  path(graphics, boardPath, { color: "#fff2e5" }, { color: "#e6c6af", width: 5 });
  path(graphics, boardPath, undefined, { color: "#fffdf6", width: 2 });
  const progress = ease(Math.min(1, elapsedMs / Math.max(1, durationMs)));
  const ordered = view.slots.map((slot) => ({ slot, projection: createObjectProjection(getBoardPosition(slot.row, slot.column)) }))
    .sort((left, right) => right.projection.anchor.depth - left.projection.anchor.depth);
  for (const { slot, projection: localProjection } of ordered) {
    const projection = boardProjection(localProjection);
    plate(graphics, projection, slot.plate === null);
    if (slot.plate === null) continue;
    const target = view.plateRotations.get(slot.id) ?? 0;
    const previous = previousRotations.get(slot.id) ?? 0;
    const rotation = presentation?.phase === "rotate" || presentation?.phase === "settle"
      ? previous + getRotationDelta(previous, target) * progress : target;
    const motion = view.sectorMotions.get(slot.id);
    const offsets = motion === undefined ? undefined : interpolateSectorOffsets(motion, progress);
    cake(graphics, projection, visibleSectors(sortSlicesByType(slot.plate.slices), view.hiddenSliceIndexes.get(slot.id)), rotation, offsets);
  }
  for (const flight of view.flights) {
    const flightProgress = Math.min(1, elapsedMs / STEP_TIMING.transferMs);
    const flightEase = ease(flightProgress);
    const projection = boardProjection(createObjectProjection(interpolateWorldPosition(flight.from, flight.to, flightEase)));
    cake(graphics, projection, visibleSectors([{ cakeTypeId: flight.event.cakeTypeId }]),
      flight.spinFrom + (flight.spinTo - flight.spinFrom) * flightEase, undefined, 12 * Math.sin(flightProgress * Math.PI));
  }
}
