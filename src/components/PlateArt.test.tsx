import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SLOT_LAYOUT } from "../game/geometry";
import { createObjectProjection, getSlotWorldPosition } from "../presentation/camera";
import { PlateArt } from "./PlateArt";

describe("empty plate artwork", () => {
  it("renders only the two recessed dish surfaces, without a center cross", () => {
    for (const slot of SLOT_LAYOUT) {
      const projection = createObjectProjection(getSlotWorldPosition(slot.id));
      const markup = renderToStaticMarkup(<svg><PlateArt projection={projection} empty /></svg>);
      expect(markup.match(/<path\b/g)).toHaveLength(2);
      expect(markup).toContain('fill="#fff8ed" stroke="#e9ad9b" stroke-width="1.4" opacity=".9"');
      expect(markup).toContain('fill="#fffaf1" stroke="#ead3be"');
    }
  });
});
