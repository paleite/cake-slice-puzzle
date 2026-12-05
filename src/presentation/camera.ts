import { SLOT_LAYOUT } from "../game/geometry";
import type { SlotId } from "../game/types";

export type WorldPosition = Readonly<{ x: number; y: number }>;
export type Point3D = Readonly<{ x: number; y: number; z: number }>;
export type ProjectedPoint = Readonly<{ x: number; y: number; depth: number; scale: number }>;

export const CAMERA_ELEVATION_DEGREES = 55;
export const CAMERA_DISTANCE = 2100;
export const CAMERA_FOCAL_LENGTH = CAMERA_DISTANCE;
const radians = CAMERA_ELEVATION_DEGREES * Math.PI / 180;
const sine = Math.sin(radians);
const cosine = Math.cos(radians);
export const CAMERA_POSITION = { x: 0, y: CAMERA_DISTANCE * cosine, z: CAMERA_DISTANCE * sine } as const;

export const COLUMN_PITCH = 110;
export const ROW_PITCH = 106;
export const TABLE_HEIGHT = -4;
// Tight framing of the projected tabletop, with extra room at the bottom for
// the foreground edge and shadow. The world camera and plate sizes are unchanged.
export const BOARD_VIEWBOX = { width: 516, height: 510 } as const;
export const BOARD_ORIGIN = { x: BOARD_VIEWBOX.width / 2, y: BOARD_VIEWBOX.height / 2 - 10 } as const;
export const ART_ORIGIN = { x: 50, y: 54 } as const;

/** Pinhole projection. All scene vertices must be strictly in front of the camera. */
export function projectWorld({ x, y, z }: Point3D): ProjectedPoint {
  const depth = CAMERA_DISTANCE - y * cosine - z * sine;
  if (!Number.isFinite(depth) || depth <= 0) { throw new RangeError("Point must be in front of the camera"); }
  const scale = CAMERA_FOCAL_LENGTH / depth;
  return { x: x * scale, y: (y * sine - z * cosine) * scale, depth, scale };
}

export function projectBoard(point: Point3D): ProjectedPoint {
  const projected = projectWorld(point);
  return { ...projected, x: projected.x + BOARD_ORIGIN.x, y: projected.y + BOARD_ORIGIN.y };
}

export function getBoardPosition(row: number, column: number): WorldPosition {
  return { x: (column - 1.5) * COLUMN_PITCH, y: (row - 2) * ROW_PITCH };
}

const positions = new Map(SLOT_LAYOUT.map((slot) => [slot.id, getBoardPosition(slot.row, slot.column)]));
export function getSlotWorldPosition(slotId: SlotId): WorldPosition {
  const position = positions.get(slotId);
  if (position === undefined) { throw new RangeError(`Unknown slot: ${slotId}`); }
  return position;
}

export const CENTER_WORLD_POSITION: WorldPosition = { x: 0, y: 0 };

export function interpolateWorldPosition(from: WorldPosition, to: WorldPosition, progress: number): WorldPosition {
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress };
}

/** Local screen coordinates are only a translation of the common world projection. */
export type ObjectProjection = Readonly<{
  position: WorldPosition;
  anchor: ProjectedPoint;
  cameraDirection: WorldPosition;
  project: (x: number, y: number, z: number) => ProjectedPoint;
}>;

export function createObjectProjection(position: WorldPosition): ObjectProjection {
  const anchor = projectBoard({ ...position, z: 0 });
  return {
    position,
    anchor,
    cameraDirection: { x: CAMERA_POSITION.x - position.x, y: CAMERA_POSITION.y - position.y },
    project(x, y, z) {
      const point = projectBoard({ x: position.x + x, y: position.y + y, z });
      return { ...point, x: point.x - anchor.x + ART_ORIGIN.x, y: point.y - anchor.y + ART_ORIGIN.y };
    },
  };
}

export function objectTransform(projection: ObjectProjection): string {
  return `translate(${projection.anchor.x - ART_ORIGIN.x} ${projection.anchor.y - ART_ORIGIN.y})`;
}

export function getViewingElevation(position: WorldPosition): number {
  return Math.atan2(CAMERA_POSITION.z, Math.hypot(position.x, CAMERA_POSITION.y - position.y)) * 180 / Math.PI;
}

/** The four corners are shared by neighboring cells; hit polygons tile the tabletop exactly. */
export function getCellPolygon(position: WorldPosition): readonly ProjectedPoint[] {
  return [
    [-COLUMN_PITCH / 2, -ROW_PITCH / 2],
    [COLUMN_PITCH / 2, -ROW_PITCH / 2],
    [COLUMN_PITCH / 2, ROW_PITCH / 2],
    [-COLUMN_PITCH / 2, ROW_PITCH / 2],
  ].map(([x, y]) => projectBoard({ x: position.x + x, y: position.y + y, z: TABLE_HEIGHT }));
}

export function getCellTarget(position: WorldPosition) {
  const corners = getCellPolygon(position);
  const left = Math.min(...corners.map((point) => point.x));
  const top = Math.min(...corners.map((point) => point.y));
  const width = Math.max(...corners.map((point) => point.x)) - left;
  const height = Math.max(...corners.map((point) => point.y)) - top;
  return {
    left: `${left / BOARD_VIEWBOX.width * 100}%`,
    top: `${top / BOARD_VIEWBOX.height * 100}%`,
    width: `${width / BOARD_VIEWBOX.width * 100}%`,
    height: `${height / BOARD_VIEWBOX.height * 100}%`,
    clipPath: `polygon(${corners.map((point) => `${(point.x - left) / width * 100}% ${(point.y - top) / height * 100}%`).join(", ")})`,
  };
}
