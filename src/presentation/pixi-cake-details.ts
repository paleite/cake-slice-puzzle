import { GraphicsPath, type Graphics } from "pixi.js";
import type { ArtShape } from "./cake-details";

const paths = new Map<string, GraphicsPath>();

function getPath(data: string): GraphicsPath {
  let path = paths.get(data);
  if (path === undefined) {
    path = new GraphicsPath(data);
    paths.set(data, path);
  }
  return path;
}

/** Paths are tessellated by Pixi directly; no SVG image or browser SVG scene. */
export function drawArtShapes(graphics: Graphics, shapes: readonly ArtShape[], x: number, y: number, scale: number): void {
  graphics.save();
  graphics.translateTransform(x, y).scaleTransform(scale, scale);
  for (const shape of shapes) {
    graphics.save();
    if (shape.translate !== undefined) graphics.translateTransform(...shape.translate);
    if (shape.rotate !== undefined) graphics.rotateTransform(shape.rotate * Math.PI / 180);
    graphics.beginPath();
    switch (shape.kind) {
      case "path": graphics.path(getPath(shape.d)); break;
      case "circle": graphics.circle(shape.cx, shape.cy, shape.r); break;
      case "ellipse": graphics.ellipse(shape.cx, shape.cy, shape.rx, shape.ry); break;
      case "rect": graphics.roundRect(shape.x, shape.y, shape.width, shape.height, shape.rx); break;
    }
    if (shape.fill !== undefined) graphics.fill({ color: shape.fill, alpha: shape.opacity ?? 1 });
    if (shape.stroke !== undefined) graphics.stroke({ color: shape.stroke, width: shape.strokeWidth ?? 1, alpha: shape.opacity ?? 1, cap: "round", join: "round" });
    graphics.restore();
  }
  graphics.restore();
}
