import { renderToStaticMarkup } from "react-dom/server";

import type { Plate as PlateType } from "../game/types";
import { debugCount } from "../lib/performance-debug";
import { beginMeasure, endMeasure, recordGauge } from "../lib/performance-recorder";
import { CENTER_WORLD_POSITION, createObjectProjection } from "../presentation/camera";
import { sortSlicesByType } from "../presentation/plate-geometry";
import { PlateScene } from "./PlateScene";

// Tray and game-over art use a standalone view centered on the same camera.
export const previewProjection = createObjectProjection(CENTER_WORLD_POSITION);

// Static SVG image sources are decoded as images, not mounted as live SVG
// subtrees. Like the Water Sort texture cache, only composition affects the
// source; identifiers and selection state do not. Bounded by entry count.
const previewSources = new Map<string, string>();
export function platePreviewSource(plate: PlateType): string {
  const key = sortSlicesByType(plate.slices).map(slice => slice.cakeTypeId).join(",");
  const cached = previewSources.get(key);
  if (cached !== undefined) { previewSources.delete(key); previewSources.set(key, cached); debugCount("preview.cacheHits"); return cached; }
  const span = beginMeasure();
  const markup = renderToStaticMarkup(<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><PlateScene plate={plate} projection={previewProjection}/></svg>);
  const source = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
  if (previewSources.size >= 48) {
    const oldest = previewSources.keys().next().value;
    if (oldest !== undefined) { previewSources.delete(oldest); }
  }
  previewSources.set(key, source);
  debugCount("preview.imagesBuilt");
  recordGauge("preview.cacheEntries", previewSources.size);
  endMeasure("preview.serializeSvg", span);
  return source;
}
