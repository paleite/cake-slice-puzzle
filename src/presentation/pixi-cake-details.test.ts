import { Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";

import { type ArtShape,COMPLETION_FACE_SHAPES, TOPPING_SHAPES } from "./cake-details";
import { CAKE_HEIGHT } from "./cake-geometry";
import { getBoardPosition, projectBoard } from "./camera";
import { drawArtShapes } from "./pixi-cake-details";

function boundsOf(shapes: readonly ArtShape[], x: number, y: number, scale: number) {
  const graphics = new Graphics();
  try {
    drawArtShapes(graphics, shapes, x, y, scale);
    const bounds = graphics.getLocalBounds();
    return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  } finally {
    graphics.destroy();
  }
}

describe("Pixi detail anchors", () => {
  it("centers the completion medallion at the projected cake top on every slot", () => {
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 4; column++) {
        const anchor = projectBoard({ ...getBoardPosition(row, column), z: CAKE_HEIGHT });
        const scale = .62 * anchor.scale;
        const bounds = boundsOf(COMPLETION_FACE_SHAPES, anchor.x, anchor.y, scale);
        expect(bounds.x + bounds.width / 2).toBeCloseTo(anchor.x, 3);
        expect(bounds.y + bounds.height / 2).toBeCloseTo(anchor.y, 3);
        expect(bounds.width).toBeGreaterThan(24 * scale);
        expect(bounds.width).toBeLessThan(24 * scale + 2);
      }
    }
  });

  it("translates all flavor toppings including locally offset and rotated paths without scaling the anchor", () => {
    for (const shapes of Object.values(TOPPING_SHAPES)) {
      for (const scale of [.6, 1.2]) {
        const local = boundsOf(shapes, 0, 0, scale);
        const placed = boundsOf(shapes, 281, 193, scale);
        expect(placed.x - local.x).toBeCloseTo(281, 3);
        expect(placed.y - local.y).toBeCloseTo(193, 3);
        expect(placed.width).toBeCloseTo(local.width, 3);
        expect(placed.height).toBeCloseTo(local.height, 3);
      }
    }
  });

  it("restores the drawing transform before subsequent board geometry", () => {
    const graphics = new Graphics();
    try {
      drawArtShapes(graphics, COMPLETION_FACE_SHAPES, 280, 180, .6);
      const transform = graphics.context.getTransform();
      expect([transform.a, transform.b, transform.c, transform.d, transform.tx, transform.ty]).toEqual([1, 0, 0, 1, 0, 0]);
    } finally {
      graphics.destroy();
    }
  });
});
