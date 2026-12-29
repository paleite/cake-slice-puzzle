import { getAdjacentSlotIds } from "../game/geometry";
import type { ResolutionRequest } from "../game/resolution-request";
import { type BoardSlot,CAKE_TYPES, type CakeTypeId, type SlotId } from "../game/types";
import { getPresentationFrame, type Presentation } from "./model";
import { STEP_TIMING } from "./timing";

export type ActivationMark = Readonly<{ slotId: SlotId; flavor: CakeTypeId; distance: number; delayMs: number; durationMs: number }>;
export type ActivationEdge = Readonly<{ from: SlotId; to: SlotId; flavor: CakeTypeId; delayMs: number; durationMs: number }>;

/** Shortest-path links explain the propagation order without adding state. */
export function buildActivationEdges(marks: readonly ActivationMark[]): readonly ActivationEdge[] {
  const byKey = new Map(marks.map((mark) => [`${mark.slotId}:${mark.flavor}`, mark]));
  const edges: ActivationEdge[] = [];
  for (const mark of marks) {
    if (mark.distance === 0) { continue; }
    const parent = getAdjacentSlotIds(mark.slotId)
      .map((slotId) => byKey.get(`${slotId}:${mark.flavor}`))
      .find((candidate) => candidate !== undefined && candidate.distance === mark.distance - 1);
    if (parent === undefined) { continue; }
    edges.push({
      from: parent.slotId,
      to: mark.slotId,
      flavor: mark.flavor,
      delayMs: parent.delayMs,
      durationMs: Math.max(90, mark.delayMs - parent.delayMs),
    });
  }
  return edges;
}

/** The matching components shrink during resolution. Only show flavors that
 * actually transfer in the certified plan, tracing their initial connectivity
 * from the placement. No change to candidate eligibility or game state. */
export function buildActivationWave(presentation: Presentation | null): readonly ActivationMark[] {
  if (presentation === null || (presentation.phase !== "activate" && presentation.phase !== "rotate")) { return []; }
  // Keep the original wave alive through the first rotation so its CSS
  // animations can finish. Later transfer beats must not replay activation.
  if (!presentation.steps[presentation.index]?.events.some((event) => event.type === "transfer")) { return []; }
  if (presentation.steps.slice(0, presentation.index).some((step) => step.events.some((event) => event.type === "transfer"))) { return []; }
  if (presentation.activationStartedAt !== undefined) { return buildPotentialActivationWave({ startState: presentation.startState, targetSlotId: presentation.placedSlotId }); }
  const slots = getPresentationFrame(presentation).slots;
  const activeFlavors = new Set(presentation.steps.slice(presentation.index).flatMap((step) =>
    step.events.flatMap((event) => event.type === "transfer" ? [event.cakeTypeId] : [])));
  return componentMarks(slots, presentation.placedSlotId, activeFlavors, false);
}

/** Cheap connectivity preview: potential activation, not a certified transfer. */
export function buildPotentialActivationWave(request: ResolutionRequest): readonly ActivationMark[] {
  return componentMarks(request.startState.slots, request.targetSlotId, new Set(CAKE_TYPES), true);
}

function componentMarks(slots: readonly BoardSlot[], origin: SlotId, activeFlavors: ReadonlySet<CakeTypeId>, requireNeighbor: boolean): readonly ActivationMark[] {
  const byId = new Map(slots.map((slot) => [slot.id, slot.plate]));
  const marks: Omit<ActivationMark, "delayMs" | "durationMs">[] = [];
  for (const flavor of CAKE_TYPES) {
    if (!activeFlavors.has(flavor)) { continue; }
    const matches = (slotId: SlotId) => byId.get(slotId)?.slices.some((slice) => slice.cakeTypeId === flavor) === true;
    if (!matches(origin)) { continue; }
    if (requireNeighbor && !getAdjacentSlotIds(origin).some(matches)) { continue; }
    const queue = [{ slotId: origin, distance: 0 }];
    const seen = new Set<SlotId>([origin]);
    for (const { slotId, distance } of queue) {
      marks.push({ slotId, flavor, distance });
      for (const neighbor of getAdjacentSlotIds(slotId)) {
        if (seen.has(neighbor) || !matches(neighbor)) { continue; }
        seen.add(neighbor);
        queue.push({ slotId: neighbor, distance: distance + 1 });
      }
    }
  }
  // Preserve the original onset schedule independently of the longer fade.
  const durationMs = 280;
  const staggerWindowMs = STEP_TIMING.activationMs - 150;
  const maxDistance = Math.max(1, ...marks.map((mark) => mark.distance));
  const interval = Math.min(65, staggerWindowMs / maxDistance);
  return marks.map((mark) => ({ ...mark, delayMs: mark.distance * interval, durationMs }));
}
