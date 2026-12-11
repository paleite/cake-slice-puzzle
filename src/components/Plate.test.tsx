import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CAKE_TYPES, type CakeTypeId, type Plate } from "../game/types";
import { CENTER_WORLD_POSITION, createObjectProjection } from "../presentation/camera";
import { platePreviewSource } from "./plate-preview-source";
import { PlateScene } from "./PlateScene";

const projection = createObjectProjection(CENTER_WORLD_POSITION);

function renderPlate(cakeTypes: CakeTypeId[], hiddenSliceIndexes?: ReadonlySet<number>) {
  const plate: Plate = { id: "test-plate", slices: cakeTypes.map((cakeTypeId) => ({ cakeTypeId })) };
  return renderToStaticMarkup(<svg><PlateScene plate={plate} projection={projection} hiddenSliceIndexes={hiddenSliceIndexes} /></svg>);
}

describe("cake completion indicator", () => {
  it.each(CAKE_TYPES)("renders a complete %s cake and its flavor-specific material", (flavor) => {
    const markup = renderPlate(Array<CakeTypeId>(6).fill(flavor));
    expect(markup).toContain('class="cake-completion-face"');
    expect(markup).toContain(`-${flavor}-top`);
    expect(markup).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("shows the face only for a visible complete single-flavor cake", () => {
    const complete = Array<CakeTypeId>(6).fill("strawberry");
    expect(renderPlate(complete)).toContain('class="cake-completion-face"');
    expect(renderPlate([...complete.slice(0, 5), "lemon"])).not.toContain('class="cake-completion-face"');
    expect(renderPlate([...complete.slice(0, 5), "blueberry"])).not.toContain('class="cake-completion-face"');
    expect(renderPlate(complete.slice(0, 5))).not.toContain('class="cake-completion-face"');
    expect(renderPlate(complete, new Set([5]))).not.toContain('class="cake-completion-face"');
  });
});

it("uses the same isolated image source for equivalent tray compositions", () => {
  const first: Plate = { id: "one", slices: [{ cakeTypeId: "mint" }, { cakeTypeId: "lemon" }] };
  const second: Plate = { id: "two", slices: [...first.slices].reverse() };
  const source = platePreviewSource(first);
  expect(platePreviewSource(second)).toBe(source);
  const markup = decodeURIComponent(source.split(",").slice(1).join(","));
  expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(markup).toContain('viewBox="0 0 100 100"');
  expect(platePreviewSource({ ...first, slices: [{ cakeTypeId: "mint" }] })).not.toBe(source);
});
