import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CakeTypeId, Plate } from "../game/types";
import { CENTER_WORLD_POSITION, createObjectProjection } from "../presentation/camera";
import { PlateScene } from "./Plate";

const projection = createObjectProjection(CENTER_WORLD_POSITION);

function renderPlate(cakeTypes: CakeTypeId[], hiddenSliceIndexes?: ReadonlySet<number>) {
  const plate: Plate = { id: "test-plate", slices: cakeTypes.map((cakeTypeId) => ({ cakeTypeId })) };
  return renderToStaticMarkup(<svg><PlateScene plate={plate} projection={projection} hiddenSliceIndexes={hiddenSliceIndexes} /></svg>);
}

describe("cake completion indicator", () => {
  it("shows the face only for a visible complete single-flavor cake", () => {
    const complete = Array<CakeTypeId>(6).fill("strawberry");
    expect(renderPlate(complete)).toContain('class="cake-completion-face"');
    expect(renderPlate([...complete.slice(0, 5), "lemon"])).not.toContain('class="cake-completion-face"');
    expect(renderPlate([...complete.slice(0, 5), "blueberry"])).not.toContain('class="cake-completion-face"');
    expect(renderPlate(complete.slice(0, 5))).not.toContain('class="cake-completion-face"');
    expect(renderPlate(complete, new Set([5]))).not.toContain('class="cake-completion-face"');
  });
});
