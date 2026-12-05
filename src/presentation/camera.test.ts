import { describe, expect, it } from "vitest";

import { SLOT_LAYOUT } from "../game/geometry";
import { CAKE_HEIGHT, CAKE_RADIUS, createCakeGeometry, visibleCutFaces,visibleOuterArcs } from "./cake-geometry";
import {
  ART_ORIGIN, BOARD_VIEWBOX, CAMERA_DISTANCE, CAMERA_ELEVATION_DEGREES,
  CENTER_WORLD_POSITION, COLUMN_PITCH, createObjectProjection,
  getBoardPosition, getCellPolygon, getCellTarget, getSlotWorldPosition,
getViewingElevation,   interpolateWorldPosition, projectBoard, projectWorld,
ROW_PITCH, TABLE_HEIGHT, } from "./camera";

describe("shared perspective camera", () => {
  it("projects the center with unit scale and rejects points behind the camera", () => {
    expect(projectWorld({ x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 0, depth: CAMERA_DISTANCE, scale: 1 });
    expect(() => projectWorld({ x: 0, y: 0, z: CAMERA_DISTANCE * 2 })).toThrow(RangeError);
    expect(getViewingElevation(CENTER_WORLD_POSITION)).toBeCloseTo(CAMERA_ELEVATION_DEGREES);
  });

  it("naturally increases viewing elevation and scale from back to front", () => {
    const back = getBoardPosition(0, 1);
    const front = getBoardPosition(4, 1);
    expect(getViewingElevation(back)).toBeLessThan(CAMERA_ELEVATION_DEGREES);
    expect(getViewingElevation(front)).toBeGreaterThan(CAMERA_ELEVATION_DEGREES);
    expect(projectWorld({ ...front, z: 0 }).scale).toBeGreaterThan(projectWorld({ ...back, z: 0 }).scale);
    expect(getViewingElevation({ x: 165, y: 0 })).toBeLessThan(getViewingElevation(CENTER_WORLD_POSITION));
  });

  it("shares exact projected boundaries between neighboring cell targets", () => {
    for (const slot of SLOT_LAYOUT.filter(candidateSlot => candidateSlot.column < 3)) {
      const corners = getCellPolygon(getSlotWorldPosition(slot.id));
      const right = getCellPolygon(getBoardPosition(slot.row, slot.column + 1));
      expect(corners[1]).toEqual(right[0]);
      expect(corners[2]).toEqual(right[3]);
    }
    for (const slot of SLOT_LAYOUT.filter(candidateSlot => candidateSlot.row < 4)) {
      const corners = getCellPolygon(getSlotWorldPosition(slot.id));
      const below = getCellPolygon(getBoardPosition(slot.row + 1, slot.column));
      expect(corners[2]).toEqual(below[1]);
      expect(corners[3]).toEqual(below[0]);
    }
    for (const slot of SLOT_LAYOUT) {
      const corners = getCellPolygon(getSlotWorldPosition(slot.id));
      expect(getCellTarget(getSlotWorldPosition(slot.id)).clipPath).toMatch(/^polygon\(/);
      for (const point of corners) {
        expect(point.x).toBeGreaterThan(0);
        expect(point.x).toBeLessThan(BOARD_VIEWBOX.width);
        expect(point.y).toBeGreaterThan(0);
        expect(point.y).toBeLessThan(BOARD_VIEWBOX.height);
      }
    }
  });

  it("fits all four tabletop corners inside the scene", () => {
    for (const x of [-2 * COLUMN_PITCH - 8, 2 * COLUMN_PITCH + 8]) {
      for (const y of [-2.5 * ROW_PITCH - 8, 2.5 * ROW_PITCH + 8]) {
        const point = projectBoard({ x, y, z: TABLE_HEIGHT });
        expect(point.x).toBeGreaterThan(0);
        expect(point.x).toBeLessThan(BOARD_VIEWBOX.width);
        expect(point.y).toBeGreaterThan(0);
        expect(point.y).toBeLessThan(BOARD_VIEWBOX.height);
      }
    }
  });

  it("fills the tighter viewBox without clipping the tabletop or projected cake geometry", () => {
    const corners = [-2 * COLUMN_PITCH - 8, 2 * COLUMN_PITCH + 8].flatMap((x) =>
      [-2.5 * ROW_PITCH - 8, 2.5 * ROW_PITCH + 8].map((y) => projectBoard({ x, y, z: TABLE_HEIGHT })));
    const width = Math.max(...corners.map((point) => point.x)) - Math.min(...corners.map((point) => point.x));
    expect(width / BOARD_VIEWBOX.width).toBeGreaterThan(.95);
    for (const point of corners) {
      expect(point.x).toBeGreaterThan(5);
      expect(point.x).toBeLessThan(BOARD_VIEWBOX.width - 5);
      expect(point.y).toBeGreaterThan(5);
      expect(point.y).toBeLessThan(BOARD_VIEWBOX.height - 5);
    }
    for (const slot of SLOT_LAYOUT) {
      const position = getSlotWorldPosition(slot.id);
      for (let angle = 0; angle < 360; angle += 5) {
        const radians = angle * Math.PI / 180;
        for (const [radius, z] of [[46, TABLE_HEIGHT], [46, 0], [CAKE_RADIUS, CAKE_HEIGHT + 12]]) {
          const point = projectBoard({ x: position.x + radius * Math.cos(radians), y: position.y + radius * Math.sin(radians), z });
          expect(point.x).toBeGreaterThan(0);
          expect(point.x).toBeLessThan(BOARD_VIEWBOX.width);
          expect(point.y).toBeGreaterThan(0);
          expect(point.y).toBeLessThan(BOARD_VIEWBOX.height);
        }
      }
    }
  });

  it("uses identical world projection for stationary and moving geometry", () => {
    for (const source of SLOT_LAYOUT) {
      for (const target of SLOT_LAYOUT) {
        const from = getSlotWorldPosition(source.id);
        const to = getSlotWorldPosition(target.id);
        for (const progress of [0, .5, 1]) {
          const position = interpolateWorldPosition(from, to, progress);
          const projection = createObjectProjection(position);
          const lift = progress === .5 ? 12 : 0;
          const { projectCakePoint } = createCakeGeometry(projection, lift);
          for (const angle of [0, 60, 120, 180, 240, 300]) {
            const radians = angle * Math.PI / 180;
            const world = projectBoard({
              x: position.x + CAKE_RADIUS * Math.cos(radians),
              y: position.y + CAKE_RADIUS * Math.sin(radians),
              z: CAKE_HEIGHT + lift,
            });
            const local = projectCakePoint(angle, CAKE_RADIUS, CAKE_HEIGHT);
            expect(local.x + projection.anchor.x - ART_ORIGIN.x).toBeCloseTo(world.x, 9);
            expect(local.y + projection.anchor.y - ART_ORIGIN.y).toBeCloseTo(world.y, 9);
            expect(local.depth).toBeCloseTo(world.depth, 9);
          }
        }
      }
    }
  });

  it("uses the actual camera direction for visible walls in every column", () => {
    const sectors = ["mint", null, null, null, null, null] as const;
    for (const slot of SLOT_LAYOUT) {
      const projection = createObjectProjection(getSlotWorldPosition(slot.id));
      const [arc] = visibleOuterArcs({ start: -90, end: 270 }, projection.cameraDirection);
      const camera = projection.cameraDirection;
      for (const angle of [arc.start, arc.end]) {
        const radians = angle * Math.PI / 180;
        expect(camera.x * Math.cos(radians) + camera.y * Math.sin(radians)).toBeCloseTo(CAKE_RADIUS, 8);
      }
      for (let rotation = 0; rotation < 360; rotation += 5) {
        for (const face of visibleCutFaces(sectors, rotation, camera)) {
          const radians = face.angle * Math.PI / 180;
          const dot = camera.x * Math.sin(radians) - camera.y * Math.cos(radians);
          expect(Math.abs(dot)).toBeGreaterThan(0);
        }
      }
    }
  });
});
