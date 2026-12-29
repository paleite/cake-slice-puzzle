import { Container, Graphics } from "pixi.js";

import { isCompletePlate } from "../game/completion";
import { GAME_CONFIG } from "../game/config";
import { SLOT_LAYOUT } from "../game/geometry";
import type { SlotId } from "../game/types";
import { debugCount } from "../lib/performance-debug";
import { beginMeasure, endMeasure } from "../lib/performance-recorder";
import { boardPath } from "../presentation/board-tabletop";
import type { BoardView } from "../presentation/board-view";
import {
  CAKE_HEIGHT, CAKE_RADIUS, type CakeSector,
CREAM_BOTTOM, CREAM_TOP, createCakeGeometry,
FROSTING_BOTTOM,   positionedSectors, positionedSegments,   sectorsTouch, visibleCutFaces, visibleOuterArcs, visibleSectors,
} from "../presentation/cake-geometry";
import { CAKE_MATERIALS } from "../presentation/cake-materials";
import { ART_ORIGIN, createObjectProjection, getBoardPosition, interpolateWorldPosition, type ObjectProjection } from "../presentation/camera";
import type { EffectDensity } from "../presentation/effects";
import type { Presentation } from "../presentation/model";
import { drawBoardEffects } from "../presentation/pixi-effects";
import { getRotationDelta, sortSlicesByType } from "../presentation/plate-geometry";
import type { BoardEffect } from "../presentation/presentation-timeline";
import { interpolateSectorOffsets } from "../presentation/sector-motion";
import { COMPLETION_FACE_SHAPES, TOPPING_SHAPES } from "./cake-details";
import { sampleClearPose } from "./clear-motion";
import { drawArtShapes } from "./pixi-cake-details";
import type { FlightSpriteArt } from "./pixi-flight-sprites";

type Paint = Readonly<{ color: string; alpha?: number }>;

/** The shared geometry emits only M/L/Z polylines, not arbitrary SVG.
 * Submit their actual projected vertices to Pixi; no SVG DOM, image or rasterization. */
function path(graphics: Graphics, data: string, fill?: Paint, stroke?: Paint & { width: number }): void {
  const closed = data.trimEnd().endsWith("Z");
  const coordinates = data.replace(/[MLZ]/g, " ").trim().split(/\s+/).map(Number);
  graphics.poly(coordinates, closed);
  if (fill !== undefined) { graphics.fill(fill); }
  if (stroke !== undefined) { graphics.stroke(stroke); }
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
  }
  const toppings = wedges.map((wedge) => ({ flavor: wedge.flavor, ...geometry.projectCakePoint(wedge.start + 30, 26, CAKE_HEIGHT + 1) }))
    .sort((left, right) => right.depth - left.depth);
  for (const topping of toppings) {
    graphics.ellipse(topping.x + 1.2 * topping.scale, topping.y + 2.1 * topping.scale, 5.6 * topping.scale, 3.1 * topping.scale).fill({ color: "#784139", alpha: .18 });
    drawArtShapes(graphics, TOPPING_SHAPES[topping.flavor], topping.x, topping.y, topping.scale);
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

export function createPixiBoardArt(flightSprites?: FlightSpriteArt) {
  const root = new Container();
  const tabletop = new Graphics();
  const slots = Array.from({ length: SLOT_LAYOUT.length }, () => new Graphics());
  const flights = new Graphics();
  const effects = new Graphics();
  path(tabletop, boardPath, { color: "#fff2e5" }, { color: "#e6c6af", width: 5 });
  path(tabletop, boardPath, undefined, { color: "#fffdf6", width: 2 });
  debugCount("pixi.tabletopBuilds");
  root.addChild(tabletop, ...slots, flights);
  if (flightSprites !== undefined) { root.addChild(flightSprites.root); }
  root.addChild(effects);
  const ordered = SLOT_LAYOUT.map(slot => ({
    id: slot.id,
    projection: boardProjection(createObjectProjection(getBoardPosition(slot.row, slot.column))),
  })).sort((left, right) => right.projection.anchor.depth - left.projection.anchor.depth);
  return { root, tabletop, slots, flights, effects, ordered, flightSprites,
    geometryKeys: new Map<SlotId, string>(),
    poseKeys: new Map<SlotId, string>(),
    flightKey: "",
    effectsActive: false,
  };
}

/** Diagnostic renderer: solid vector primitives, bounded reusable graphics,
 * same geometry and transfer presentation, no filter/pattern/gradient effects. */
export function drawPixiBoard(
  art: ReturnType<typeof createPixiBoardArt>,
  view: BoardView,
  presentation: Presentation | null,
  elapsedMs: number,
  durationMs: number,
  previousRotations: ReadonlyMap<SlotId, number>,
  reducedMotion: boolean,
  fx?: Readonly<{ effects: readonly BoardEffect[]; elapsedMs: number; density: EffectDensity }>,
): boolean {
  let dirty = false;
  const progress = ease(Math.min(1, elapsedMs / Math.max(1, durationMs)));
  const byId = new Map(view.slots.map(slot => [slot.id, slot]));
  for (const [index, { id, projection }] of art.ordered.entries()) {
    const slot = byId.get(id);
    if (slot === undefined) { continue; }
    const graphics = art.slots[index];
    const target = view.plateRotations.get(id) ?? 0;
    const previous = previousRotations.get(id) ?? 0;
    const rotation = presentation?.phase === "rotate" || presentation?.phase === "settle"
      ? previous + getRotationDelta(previous, target) * progress : target;
    const motion = view.sectorMotions.get(id);
    const offsets = motion === undefined ? undefined : interpolateSectorOffsets(motion, progress);
    const sectors = slot.plate === null ? null : visibleSectors(sortSlicesByType(slot.plate.slices), view.hiddenSliceIndexes.get(id));
    const geometryKey = sectors === null ? "empty" : JSON.stringify([sectors, rotation, offsets ?? null]);
    const geometryChanged = art.geometryKeys.get(id) !== geometryKey;
    if (geometryChanged) {
      const span = beginMeasure();
      art.geometryKeys.set(id, geometryKey);
      graphics.clear();
      plate(graphics, projection, slot.plate === null);
      if (slot.plate !== null && sectors !== null) {
        cake(graphics, projection, sectors, rotation, offsets);
        if (sectors.filter(flavor => flavor !== null).length === GAME_CONFIG.plateCapacity && isCompletePlate(slot.plate)) {
          const face = projection.project(0, 0, CAKE_HEIGHT);
          drawArtShapes(graphics, COMPLETION_FACE_SHAPES, face.x, face.y, .62 * face.scale);
        }
      }
      endMeasure("pixi.slotGeometry", span);
      debugCount("pixi.slotGeometryBuilds");
      dirty = true;
    }

    // Clear animation is an object transform, not a geometry invalidation.
    const clearDelay = view.clearDelays.get(id) ?? 0;
    const pose = view.clearingSlotIds.has(id) && slot.plate !== null
      ? sampleClearPose((elapsedMs - clearDelay) / Math.max(1, view.clearDurationMs), reducedMotion) : null;
    const poseKey = pose === null ? "static" : JSON.stringify(pose);
    if (geometryChanged || art.poseKeys.get(id) !== poseKey) {
      art.poseKeys.set(id, poseKey);
      graphics.alpha = 1;
      graphics.scale.set(1);
      graphics.rotation = 0;
      graphics.pivot.set(0);
      graphics.position.set(0);
      if (pose !== null) {
        const bounds = graphics.getLocalBounds();
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        graphics.pivot.set(centerX, centerY);
        graphics.position.set(centerX, centerY);
        graphics.scale.set(pose.scale);
        graphics.rotation = pose.rotationDegrees * Math.PI / 180;
        graphics.alpha = pose.alpha;
      }
      dirty = true;
    }
  }

  const flightKey = view.flights.length === 0 ? "" : JSON.stringify([view.flights, elapsedMs]);
  if (flightKey !== art.flightKey) {
    const span = beginMeasure();
    art.flightKey = flightKey;
    art.flights.clear();
    art.flightSprites?.reset();
    let proceduralFlights = 0;
    for (const flight of view.flights) {
      // A staggered flight waits visibly on its source wedge. Skipping it
      // while queued hides the slice twice: the source plate already removes
      // outgoing wedges, so the delayed slice would vanish and pop in midair.
      const flightProgress = Math.min(1, Math.max(0, (elapsedMs - flight.delayMs) / Math.max(1, flight.durationMs)));
      const flightEase = ease(flightProgress);
      const projection = boardProjection(createObjectProjection(interpolateWorldPosition(flight.from, flight.to, flightEase)));
      const rotation = flight.spinFrom + (flight.spinTo - flight.spinFrom) * flightEase;
      const lift = 12 * Math.sin(flightProgress * Math.PI);
      if (art.flightSprites !== undefined) {
        const spriteSpan = beginMeasure();
        const rendered = art.flightSprites.draw(flight.event.cakeTypeId, rotation, projection, lift);
        endMeasure("pixi.flightSprite", spriteSpan);
        if (rendered) { continue; }
      }
      proceduralFlights++;
      cake(art.flights, projection, visibleSectors([{ cakeTypeId: flight.event.cakeTypeId }]), rotation, undefined, lift);
    }
    art.flightSprites?.finish();
    endMeasure(art.flightSprites === undefined ? "pixi.flightGeometry" : "pixi.flightHybridPreparation", span);
    if (art.flightSprites === undefined || proceduralFlights > 0) { debugCount("pixi.flightGeometryBuilds"); }
    if (art.flightSprites !== undefined) { debugCount("pixi.flightProceduralSamples", proceduralFlights); }
    dirty = true;
  }

  if (fx !== undefined) {
    const wasActive = art.effectsActive;
    art.effectsActive = drawBoardEffects(art.effects, fx.effects, fx.elapsedMs, fx.density, reducedMotion);
    if (art.effectsActive || wasActive) { dirty = true; }
  } else if (art.effectsActive) {
    art.effects.clear();
    art.effectsActive = false;
    dirty = true;
  }
  return dirty;
}
