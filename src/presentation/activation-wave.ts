import { getAdjacentSlotIds } from "../game/geometry";
import { CAKE_TYPES, type CakeTypeId, type SlotId } from "../game/types";
import { getPresentationFrame, type Presentation } from "./model";
import { STEP_TIMING } from "./timing";

export type ActivationMark = Readonly<{ slotId: SlotId; flavor: CakeTypeId; distance: number; delayMs: number; durationMs: number }>;

/** The matching components shrink during resolution. Only show flavors that
 * actually transfer in the certified plan, tracing their initial connectivity
 * from the placement. No change to candidate eligibility or game state. */
export function buildActivationWave(presentation: Presentation | null): readonly ActivationMark[] {
  if (presentation?.phase !== "activate") return [];
  const slots = getPresentationFrame(presentation).slots;
  const byId = new Map(slots.map((slot) => [slot.id, slot.plate]));
  const activeFlavors = new Set(presentation.steps.slice(presentation.index).flatMap((step) =>
    step.events.flatMap((event) => event.type === "transfer" ? [event.cakeTypeId] : [])));
  const marks: Omit<ActivationMark, "delayMs" | "durationMs">[] = [];
  for (const flavor of CAKE_TYPES) {
    if (!activeFlavors.has(flavor)) continue;
    const matches = (slotId: SlotId) => byId.get(slotId)?.slices.some((slice) => slice.cakeTypeId === flavor) === true;
    if (!matches(presentation.placedSlotId)) continue;
    const queue = [{ slotId: presentation.placedSlotId, distance: 0 }];
    const seen = new Set<SlotId>([presentation.placedSlotId]);
    for (const { slotId, distance } of queue) {
      marks.push({ slotId, flavor, distance });
      for (const neighbor of getAdjacentSlotIds(slotId)) {
        if (seen.has(neighbor) || !matches(neighbor)) continue;
        seen.add(neighbor);
        queue.push({ slotId: neighbor, distance: distance + 1 });
      }
    }
  }
  const durationMs = 150;
  const maxDistance = Math.max(1, ...marks.map((mark) => mark.distance));
  const interval = Math.min(65, (STEP_TIMING.activationMs - durationMs) / maxDistance);
  return marks.map((mark) => ({ ...mark, delayMs: mark.distance * interval, durationMs }));
}
