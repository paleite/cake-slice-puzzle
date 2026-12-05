import { Container, Rectangle, Sprite, Texture } from "pixi.js";

import atlasUrl from "../assets/cake/experimental-flight-atlas.png?url";
import { GAME_CONFIG } from "../game/config";
import { SLOT_LAYOUT } from "../game/geometry";
import type { CakeTypeId } from "../game/types";
import { debugCount } from "../lib/performance-debug";
import { CAKE_HEIGHT, CAKE_RADIUS, sectorBoundary } from "./cake-geometry";
import type { ObjectProjection } from "./camera";
import { FLIGHT_ATLAS_CELL, FLIGHT_ATLAS_FRAMES, FLIGHT_ATLAS_HEIGHT, FLIGHT_ATLAS_WIDTH, flightSpriteFrame } from "./flight-sprite-frames";

/** Owned by one Pixi board, loaded only behind the URL flag.
 * No runtime rasterization, no per-frame texture construction. */
export async function loadFlightSpriteArt() {
  const image = new Image();
  image.src = atlasUrl;
  await image.decode();
  if (image.naturalWidth !== FLIGHT_ATLAS_WIDTH || image.naturalHeight !== FLIGHT_ATLAS_HEIGHT) { throw new Error("Unexpected flight atlas size"); }
  const atlas = Texture.from(image, true);
  const frames = Array.from({ length: 2 }, (_rowValue, row) => Array.from({ length: FLIGHT_ATLAS_FRAMES }, (_columnValue, column) =>
    new Texture({ source: atlas.source, frame: new Rectangle(column * FLIGHT_ATLAS_CELL, row * FLIGHT_ATLAS_CELL, FLIGHT_ATLAS_CELL, FLIGHT_ATLAS_CELL) }),
  ));
  const root = new Container();
  const pool: Sprite[] = [];
  let used = 0;
  // Upper bound: every slice on the board could be in a transfer beat.
  const maximumSprites = SLOT_LAYOUT.length * GAME_CONFIG.plateCapacity;
  return {
    root,
    reset() { used = 0; },
    draw(flavor: CakeTypeId, rotation: number, projection: ObjectProjection, lift: number): boolean {
      const frame = flightSpriteFrame(flavor, rotation);
      if (frame === null || used >= maximumSprites) { return false; }
      const texture = frames[frame.row][frame.column];
      let sprite = pool[used] as Sprite | undefined;
      if (sprite === undefined) {
        sprite = new Sprite(texture);
        sprite.anchor.set(.5);
        pool.push(sprite);
        root.addChild(sprite);
      }
      used++;
      sprite.texture = texture;
      // Match the original wedge midpoint and lift. Concept art proportions
      // and viewing angle are intentionally approximate, not pixel-parity.
      const midpoint = (sectorBoundary(0, rotation) + 30) * Math.PI / 180;
      const point = projection.project(Math.cos(midpoint) * CAKE_RADIUS * .55, Math.sin(midpoint) * CAKE_RADIUS * .55, CAKE_HEIGHT / 2 + lift);
      sprite.position.set(point.x, point.y);
      sprite.scale.set((CAKE_RADIUS * 1.25 / FLIGHT_ATLAS_CELL) * point.scale);
      sprite.visible = true;
      debugCount("pixi.flightSpriteSamples");
      return true;
    },
    finish() {
      for (let index = used; index < pool.length; index++) { pool[index].visible = false; }
    },
    destroy() {
      root.destroy({ children: true });
      for (const row of frames) {for (const texture of row) {texture.destroy(false);}}
      atlas.destroy(true);
    },
  };
}
export type FlightSpriteArt = Awaited<ReturnType<typeof loadFlightSpriteArt>>;
