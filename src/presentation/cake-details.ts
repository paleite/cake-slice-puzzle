import type { CakeTypeId } from "../game/types";

type ShapeStyle = Readonly<{
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  translate?: readonly [number, number];
  rotate?: number;
}>;

export type ArtShape = ShapeStyle & (
  | Readonly<{ kind: "path"; d: string }>
  | Readonly<{ kind: "circle"; cx: number; cy: number; r: number }>
  | Readonly<{ kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }>
  | Readonly<{ kind: "rect"; x: number; y: number; width: number; height: number; rx: number }>
);

const path = (d: string, style: ShapeStyle): ArtShape => ({ kind: "path", d, ...style });
const circle = (cx: number, cy: number, r: number, style: ShapeStyle): ArtShape => ({ kind: "circle", cx, cy, r, ...style });
const ellipse = (cx: number, cy: number, rx: number, ry: number, style: ShapeStyle): ArtShape => ({ kind: "ellipse", cx, cy, rx, ry, ...style });

/** One source for both SVG and native Pixi paths. Coordinates are in local artwork space. */
export const TOPPING_SHAPES: Readonly<Record<CakeTypeId, readonly ArtShape[]>> = {
  strawberry: [
    path("M-4.5-2C-8-7-3-9 0-6.5C4-10 8-5 4.5-1L0 5Z", { fill: "#d95069", stroke: "#a84d58", strokeWidth: .65 }),
    path("M-4-6-5-8-1-7 0-10 2-7 5-8 4-6 0-4.5Z", { fill: "#65985c" }),
    path("M-4-4Q-5-2-2-1", { stroke: "#ffb6c2", strokeWidth: 1 }),
    circle(-2.1, -3.7, .6, { fill: "#fff0bf" }),
    circle(2.2, -3, .6, { fill: "#fff0bf" }),
    circle(0, .3, .6, { fill: "#fff0bf" }),
  ],
  mint: [
    path("M0 3Q-9-1-7-7Q0-10 0 3Z", { fill: "#4b9b65", stroke: "#397c50", strokeWidth: .65 }),
    path("M0 3Q0-9 7-8Q11-2 0 3Z", { fill: "#76b982", stroke: "#397c50", strokeWidth: .65 }),
    path("M-5-5 0 3 5-5", { stroke: "#c4eeb6", strokeWidth: .75 }),
  ],
  blueberry: ([[-3.2, -2.5], [3, -3.7], [0, 2]] as const).flatMap((translate) => [
    circle(0, 0, 3.5, { fill: "#5967af", stroke: "#47477d", strokeWidth: .6, translate }),
    path("m-1.6-1 1.6.7 1.4-1-.4 1.6.9 1.2-1.7-.4-1.3.7.3-1.5Z", { fill: "#aeb8eb", translate }),
    circle(-1.3, -1.8, .65, { fill: "#d9e2ff", translate }),
  ]),
  lemon: [
    path("M-6 2A6 6 0 0 1 6 2Z", { fill: "#fff5b0", stroke: "#b18a39", strokeWidth: .8 }),
    path("M-4.7 1A4.7 4.7 0 0 1 4.7 1Z", { fill: "#f6ce45" }),
    path("M0 1v-4.7M0 1l-3.4-3.1M0 1l3.4-3.1", { stroke: "#fff8ce", strokeWidth: .8 }),
  ],
  orange: [
    ellipse(0, -1, 5.7, 4.5, { fill: "#f9b363", stroke: "#ba743a", strokeWidth: .75 }),
    ellipse(0, -1.2, 4.5, 3.4, { fill: "#ed8b32", stroke: "#ffe2a0", strokeWidth: .8 }),
    path("M0-4.5V2.2M-4-3 4 1M-4 1 4-3", { stroke: "#ffe6b0", strokeWidth: .75 }),
    path("M0-5Q2-8 5-7L3-4Z", { fill: "#66975a" }),
  ],
  chocolate: [
    { kind: "rect", x: -5.3, y: -6, width: 10.6, height: 9, rx: 1.2, fill: "#6e4335", stroke: "#56372b", strokeWidth: .8, rotate: 13 },
    path("M-4.3-5h8.5M0-5v7M-4.3-1.5h8.5", { stroke: "#bd8b70", strokeWidth: .8, rotate: 13 }),
    path("M-4.5-4.8h3.6", { stroke: "#d6a78b", strokeWidth: 1, rotate: 13 }),
  ],
  vanilla: [
    path("M-6 4Q-3-6 5-7M-2 5Q1-4 6-3", { stroke: "#655045", strokeWidth: 2.1 }),
    path("M-5 2Q-2-4 3-6", { stroke: "#ad8f70", strokeWidth: .65 }),
    circle(-4, -3, .75, { fill: "#806650" }),
    circle(4, 3, .65, { fill: "#806650" }),
  ],
  "red-velvet": [
    path("M-6 2Q-8-2-3-4Q-4-8 0-9Q4-7 4-4Q9-2 6 2Q1 6-6 2Z", { fill: "#fff4dc", stroke: "#d4bca8", strokeWidth: .75 }),
    path("M-5 0Q0 3 5-1M-3-4Q0-2 3-4", { stroke: "#d4bca8", strokeWidth: .8 }),
    circle(0, -7, .8, { fill: "#9e304b" }),
  ],
};

export const COMPLETION_FACE_SHAPES: readonly ArtShape[] = [
  ellipse(0, 0, 12, 8, { fill: "#fff4dc", stroke: "#5b3a2e", strokeWidth: .8 }),
  ellipse(-5, -2, 1.6, 2, { fill: "#5b3a2e" }),
  ellipse(5, -2, 1.6, 2, { fill: "#5b3a2e" }),
  circle(-5.5, -3, .5, { fill: "#fff", opacity: .75 }),
  circle(4.5, -3, .5, { fill: "#fff", opacity: .75 }),
  path("M-2 2.2 Q0 4.2 2 2.2", { stroke: "#5b3a2e", strokeWidth: 1 }),
  ellipse(-9, 1.6, 2.4, 1.2, { fill: "#e8848c", opacity: .6 }),
  ellipse(9, 1.6, 2.4, 1.2, { fill: "#e8848c", opacity: .6 }),
];
