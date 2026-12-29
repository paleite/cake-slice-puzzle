import type { Graphics } from "pixi.js";

import type { CakeTypeId, SlotId } from "../game/types";
import { CAKE_MATERIALS } from "./cake-materials";
import { getSlotWorldPosition,projectBoard } from "./camera";
import { type EffectDensity,getEffectBudget } from "./effects";
import type { BoardEffect } from "./presentation-timeline";

type Point = Readonly<{ x: number; y: number }>;

/** Deterministic variation keeps effects reproducible and testable. */
export function effectRandom(seed: number, index: number, salt: number): number {
  let value = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b)
    ^ Math.imul(index + 1, 0x7feb352d)
    ^ Math.imul(salt + 1, 0x846ca68b);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const easeOut = (progress: number): number => 1 - (1 - progress) ** 3;
const fade = (progress: number, power = 1): number => Math.max(0, (1 - progress) ** power);

function effectPoint(slotId: SlotId, z: number): Point {
  return projectBoard({ ...getSlotWorldPosition(slotId), z });
}

function ring(graphics: Graphics, x: number, y: number, radius: number, color: string, width: number, alpha: number): void {
  if (alpha <= 0 || radius <= 0) { return; }
  graphics.circle(x, y, radius).stroke({ color, width, alpha });
}

function star(graphics: Graphics, x: number, y: number, outer: number, inner: number, rotation: number, color: string, alpha: number): void {
  if (alpha <= 0 || outer <= 0) { return; }
  const points: number[] = [];
  for (let index = 0; index < 8; index += 1) {
    const angle = rotation + index * Math.PI / 4;
    const radius = index % 2 === 0 ? outer : inner;
    points.push(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  graphics.poly(points, true).fill({ color, alpha });
}

function palette(flavor: CakeTypeId): readonly string[] {
  const material = CAKE_MATERIALS[flavor];
  return [material.frosting, material.spongeLight, material.cream, material.seam, "#fffdf6"];
}

function drawClear(graphics: Graphics, effect: BoardEffect, progress: number, density: EffectDensity): void {
  if (effect.slotId === undefined || effect.flavor === undefined) { return; }
  const budget = getEffectBudget(density);
  const point = effectPoint(effect.slotId, 10);
  const colors = palette(effect.flavor);
  const outward = easeOut(progress);

  for (let index = 0; index < budget.rings; index += 1) {
    const delayed = clamp01(progress * 1.2 - index * .12);
    if (delayed <= 0) { continue; }
    const radius = 8 + index * 4 + (34 - index * 6) * easeOut(delayed);
    ring(graphics, point.x, point.y, radius, index === 0 ? colors[0] : "#fff7e8", 3 - index * .7, fade(delayed, 1.25) * .85);
  }

  const puff = Math.sin(Math.PI * clamp01(progress * 1.4));
  for (let index = 0; index < 3; index += 1) {
    const angle = index * 2.1 + effect.seed * .01;
    const drift = 8 * outward;
    graphics.circle(
      point.x + Math.cos(angle) * drift,
      point.y + Math.sin(angle) * drift * .65 - 4 * progress,
      (10 + index * 3) * (.65 + progress * .55),
    ).fill({ color: index === 0 ? "#fff7e8" : colors[2], alpha: .14 * puff });
  }

  for (let index = 0; index < budget.crumbs; index += 1) {
    const angle = effectRandom(effect.seed, index, 1) * Math.PI * 2;
    const speed = 24 + effectRandom(effect.seed, index, 2) * 38;
    const x = point.x + Math.cos(angle) * speed * outward;
    const y = point.y + Math.sin(angle) * speed * .62 * outward + 34 * progress * progress - 5;
    const size = (3.2 + effectRandom(effect.seed, index, 3) * 3.4) * (1 - progress * .35);
    const color = colors[index % colors.length];
    graphics.circle(x, y, size).fill({ color, alpha: fade(progress, 1.1) });
  }

  for (let index = 0; index < budget.sparkles; index += 1) {
    const angle = effectRandom(effect.seed, index, 4) * Math.PI * 2;
    const distance = 8 + effectRandom(effect.seed, index, 5) * 16 + 20 * outward;
    const x = point.x + Math.cos(angle) * distance;
    const y = point.y + Math.sin(angle) * distance * .68 - 9 * progress;
    const twinkle = Math.sin(Math.PI * clamp01(progress * 1.3));
    const size = (5 + effectRandom(effect.seed, index, 6) * 5) * (.65 + twinkle * .45);
    star(graphics, x, y, size, size * .36, angle, index % 3 === 0 ? "#fffdf4" : colors[0], twinkle * .9);
  }
}

function drawLanding(graphics: Graphics, effect: BoardEffect, progress: number, density: EffectDensity): void {
  if (effect.slotId === undefined || effect.flavor === undefined) { return; }
  const budget = getEffectBudget(density);
  const point = effectPoint(effect.slotId, 8);
  const colors = palette(effect.flavor);
  const outward = easeOut(progress);

  ring(graphics, point.x, point.y, 5 + 17 * outward, colors[0], 2.4, fade(progress, 1.2) * .8);
  if (budget.rings > 1) {
    ring(graphics, point.x, point.y, 2 + 9 * outward, "#fff9ef", 1.4, fade(progress, 1.4) * .65);
  }

  const crumbs = Math.min(budget.crumbs, 5);
  for (let index = 0; index < crumbs; index += 1) {
    const angle = effectRandom(effect.seed, index, 11) * Math.PI * 2;
    const speed = 9 + effectRandom(effect.seed, index, 12) * 19;
    const x = point.x + Math.cos(angle) * speed * outward;
    const y = point.y + Math.sin(angle) * speed * .6 * outward + 12 * progress * progress;
    const size = (2.4 + effectRandom(effect.seed, index, 13) * 2.2) * (1 - progress * .35);
    graphics.circle(x, y, size).fill({ color: colors[index % colors.length], alpha: fade(progress, 1.1) });
  }

  const sparkles = Math.min(budget.sparkles, 4);
  for (let index = 0; index < sparkles; index += 1) {
    const angle = effectRandom(effect.seed, index, 14) * Math.PI * 2;
    const distance = 6 + effectRandom(effect.seed, index, 15) * 8 + 11 * outward;
    const twinkle = Math.sin(Math.PI * clamp01(progress * 1.2));
    const size = (3.8 + effectRandom(effect.seed, index, 16) * 3.2) * (.7 + twinkle * .3);
    star(
      graphics,
      point.x + Math.cos(angle) * distance,
      point.y + Math.sin(angle) * distance * .65 - 4 * progress,
      size,
      size * .35,
      angle,
      index % 2 === 0 ? "#fffdf4" : colors[0],
      twinkle * .85,
    );
  }
}

function drawCombo(graphics: Graphics, effect: BoardEffect, progress: number, density: EffectDensity): void {
  const budget = getEffectBudget(density);
  const point = projectBoard({ x: 0, y: 0, z: 18 });
  const outward = easeOut(progress);
  ring(graphics, point.x, point.y, 24 + 52 * outward, "#f3c96b", 4, fade(progress, 1.2) * .7);
  ring(graphics, point.x, point.y, 18 + 34 * outward, "#fff7dc", 2.2, fade(progress, 1.4) * .55);

  for (let index = 0; index < budget.comboSparkles; index += 1) {
    const angle = index * Math.PI * 2 / Math.max(1, budget.comboSparkles) + progress * .25;
    const distance = 26 + 34 * outward + effectRandom(effect.seed, index, 22) * 12;
    const twinkle = Math.sin(Math.PI * clamp01(progress * 1.15 - index * .025));
    const size = (5 + effectRandom(effect.seed, index, 23) * 5) * (.65 + twinkle * .4);
    const color = index % 3 === 0 ? "#ffb2c4" : index % 3 === 1 ? "#fff4d3" : "#f3c96b";
    star(
      graphics,
      point.x + Math.cos(angle) * distance,
      point.y + Math.sin(angle) * distance * .64 - 8 * progress,
      size,
      size * .35,
      angle,
      color,
      twinkle * .85,
    );
  }
}

/** Draw all currently active layered effects. Pure vector primitives are the
 * fallback when sprite atlases are unavailable; no texture lookup is required. */
export function drawBoardEffects(
  graphics: Graphics,
  effects: readonly BoardEffect[],
  elapsedMs: number,
  density: EffectDensity,
  reducedMotion: boolean,
): boolean {
  graphics.clear();
  if (reducedMotion || density === "off") { return false; }
  let active = false;
  for (const effect of effects) {
    const local = elapsedMs - effect.startMs;
    if (local < 0 || local >= effect.durationMs) { continue; }
    active = true;
    const progress = clamp01(local / Math.max(1, effect.durationMs));
    if (effect.kind === "landing") { drawLanding(graphics, effect, progress, density); }
    else if (effect.kind === "clear") { drawClear(graphics, effect, progress, density); }
    else { drawCombo(graphics, effect, progress, density); }
  }
  return active;
}
