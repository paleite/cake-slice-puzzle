import { COLUMN_PITCH, ROW_PITCH, TABLE_HEIGHT, projectBoard } from "./camera";

const boardCorners = [
  [-2 * COLUMN_PITCH - 8, -2.5 * ROW_PITCH - 8],
  [2 * COLUMN_PITCH + 8, -2.5 * ROW_PITCH - 8],
  [2 * COLUMN_PITCH + 8, 2.5 * ROW_PITCH + 8],
  [-2 * COLUMN_PITCH - 8, 2.5 * ROW_PITCH + 8],
].map(([x, y]) => projectBoard({ x, y, z: TABLE_HEIGHT }));
export const boardPath = "M" + boardCorners.map((point) => `${point.x} ${point.y}`).join(" L") + " Z";
