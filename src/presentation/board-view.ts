import type { BoardSlot, CakeTypeId, GameState, SlotId, TransferEvent } from "../game/types";
import { getSlotWorldPosition, type WorldPosition } from "./camera";
import { getPresentationFrame, getPresentationStep, type Presentation } from "./model";
import {
  getDirectionDegrees,
  getIncomingRotation,
  normalizeAngle,
  normalizeSignedAngle,
  sortSlicesByType,
} from "./plate-geometry";
import { getArrivalMotion, getDepartureMotion, getOutgoingSectorIndexes, hasSectorMotion, type SectorMotion } from "./sector-motion";
import { getCascadeScale, getClearDelays, getTransferFlightTiming, STEP_TIMING } from "./timing";

export type SlotCenter = WorldPosition;

export type SliceFlightView = {
  /** The target wedge is unique within a resolution beat. */
  targetSectorIndex: number;
  event: TransferEvent;
  from: SlotCenter;
  to: SlotCenter;
  spinFrom: number;
  spinTo: number;
  delayMs: number;
  durationMs: number;
};

export type BoardView = {
  slots: readonly BoardSlot[];
  isAnimating: boolean;
  stepIndex: number;
  placedSlotId: SlotId | null;
  clearingSlotIds: ReadonlySet<SlotId>;
  arrivedSlotIds: ReadonlySet<SlotId>;
  flights: readonly SliceFlightView[];
  clearDelays: ReadonlyMap<SlotId, number>;
  clearDurationMs: number;
  plateRotations: ReadonlyMap<SlotId, number>;
  hiddenSliceIndexes: ReadonlyMap<SlotId, ReadonlySet<number>>;
  sectorMotions: ReadonlyMap<SlotId, SectorMotion>;
};

type IncomingWedge = {
  cakeTypeId: CakeTypeId;
  indexes: number[];
};

/** World-space center, not screen percentages. */
export const getSlotCenter = getSlotWorldPosition;

function getIncomingWedges(presentation: Presentation, stepIndex: number): ReadonlyMap<SlotId, IncomingWedge> {
  const incoming = new Map<SlotId, IncomingWedge>();
  const step = presentation.steps[stepIndex] as Presentation["steps"][number] | undefined;
  if (step === undefined) { return incoming; }

  const counts = new Map<SlotId, { cakeTypeId: CakeTypeId; count: number }>();
  for (const event of step.events) {
    if (event.type !== "transfer") { continue; }
    const existing = counts.get(event.targetSlotId);
    if (existing === undefined) {
      counts.set(event.targetSlotId, { cakeTypeId: event.cakeTypeId, count: event.sliceCount });
    } else {
      existing.count += event.sliceCount;
    }
  }

  const postSlots = new Map(step.state.slots.map((slot) => [slot.id, slot]));
  for (const [targetSlotId, { cakeTypeId, count }] of counts) {
    const postPlate = postSlots.get(targetSlotId)?.plate;
    if (postPlate === null || postPlate === undefined) { continue; }
    const sorted = sortSlicesByType(postPlate.slices);
    const indexes: number[] = [];
    for (let index = sorted.length - 1; index >= 0 && indexes.length < count; index -= 1) {
      if (sorted[index].cakeTypeId === cakeTypeId) { indexes.push(index); }
    }
    incoming.set(targetSlotId, { cakeTypeId, indexes: indexes.reverse() });
  }
  return incoming;
}

function getDisplaySlots(
  presentation: Presentation,
  incoming: ReadonlyMap<SlotId, IncomingWedge>,
): readonly BoardSlot[] {
  const frameSlots = getPresentationFrame(presentation).slots;
  const step = getPresentationStep(presentation);
  if (step === undefined) { return frameSlots; }

  const postStepSlots = new Map(step.state.slots.map((slot) => [slot.id, slot]));
  return frameSlots.map((slot) => {
    if (incoming.has(slot.id)) { return postStepSlots.get(slot.id) ?? slot; }
    return slot;
  });
}

function getArrivedSlotIds(presentation: Presentation): ReadonlySet<SlotId> {
  const arrivedSlotIds = new Set<SlotId>();
  if (presentation.index === 0) { return arrivedSlotIds; }

  const previousStep = presentation.steps[presentation.index - 1] as Presentation["steps"][number] | undefined;
  for (const event of previousStep?.events ?? []) {
    if (event.type === "transfer") { arrivedSlotIds.add(event.targetSlotId); }
  }
  return arrivedSlotIds;
}

function getStepRotations(presentation: Presentation, stepIndex: number): ReadonlyMap<SlotId, number> {
  const rotations = new Map<SlotId, number>();
  const step = presentation.steps[stepIndex] as Presentation["steps"][number] | undefined;
  if (step === undefined) { return rotations; }

  const frame = stepIndex === 0 ? presentation.startState : presentation.steps[stepIndex - 1].state;
  const plates = new Map(frame.slots.map((slot) => [slot.id, slot.plate]));
  const incoming = getIncomingWedges(presentation, stepIndex);

  for (const event of step.events) {
    if (event.type !== "transfer") { continue; }
    const source = getSlotCenter(event.sourceSlotId);
    const target = getSlotCenter(event.targetSlotId);
    const sourcePlate = plates.get(event.sourceSlotId);

    if (sourcePlate !== null && sourcePlate !== undefined && !rotations.has(event.sourceSlotId)) {
      rotations.set(
        event.sourceSlotId,
        normalizeSignedAngle(getDirectionDegrees(source, target) - (getOutgoingSectorIndexes(sourcePlate.slices, event.cakeTypeId, event.sliceCount)[0] * 60 + 30)),
      );
    }
    if (!rotations.has(event.targetSlotId)) {
      const firstIncoming = incoming.get(event.targetSlotId)?.indexes[0];
      if (firstIncoming !== undefined) {
        rotations.set(
          event.targetSlotId,
          getIncomingRotation(firstIncoming, source, target),
        );
      }
    }
  }
  return rotations;
}

function getFlights(
  presentation: Presentation,
  incoming: ReadonlyMap<SlotId, IncomingWedge>,
): readonly SliceFlightView[] {
  if (presentation.phase !== "resolve") { return []; }
  const step = getPresentationStep(presentation);
  if (step === undefined) { return []; }

  const frame = presentation.index === 0
    ? presentation.startState
    : presentation.steps[presentation.index - 1].state;
  const plates = new Map(frame.slots.map((slot) => [slot.id, slot.plate]));
  const rotations = getStepRotations(presentation, presentation.index);
  const consumed = new Map<SlotId, number>();
  const flights: SliceFlightView[] = [];
  const scale = getCascadeScale(presentation, presentation.index);
  const flightTiming = getTransferFlightTiming(step, scale);

  for (const event of step.events) {
    if (event.type !== "transfer") { continue; }
    const sourcePlate = plates.get(event.sourceSlotId);
    if (sourcePlate === null || sourcePlate === undefined) { continue; }

    const from = getSlotCenter(event.sourceSlotId);
    const to = getSlotCenter(event.targetSlotId);
    const sourceRotation = rotations.get(event.sourceSlotId) ?? 0;
    const targetRotation = rotations.get(event.targetSlotId) ?? 0;
    const outgoingIndexes = getOutgoingSectorIndexes(sourcePlate.slices, event.cakeTypeId, event.sliceCount);
    const incomingIndexes = incoming.get(event.targetSlotId)?.indexes ?? [];

    for (const outgoingIndex of outgoingIndexes) {
      const consumedCount = consumed.get(event.targetSlotId) ?? 0;
      const incomingIndex = incomingIndexes[consumedCount] as number | undefined;
      consumed.set(event.targetSlotId, consumedCount + 1);
      if (incomingIndex === undefined) { continue; }

      const spinFrom = normalizeAngle(outgoingIndex * 60 + sourceRotation);
      const freeStart = normalizeAngle(incomingIndex * 60 + targetRotation);
      let delta = ((freeStart - spinFrom + 540) % 360) - 180;
      if (Math.abs(delta) < 45) { delta += delta <= 0 ? -360 : 360; }
      flights.push({
        targetSectorIndex: incomingIndex,
        event,
        from,
        to,
        spinFrom,
        spinTo: spinFrom + delta,
        delayMs: flights.length * flightTiming.staggerMs,
        durationMs: flightTiming.durationMs,
      });
    }
  }
  return flights;
}

function getPlateRotations(presentation: Presentation): ReadonlyMap<SlotId, number> {
  const rotations = new Map<SlotId, number>();
  if (presentation.phase === "settle") { return rotations; }

  for (let stepIndex = 0; stepIndex <= presentation.index; stepIndex += 1) {
    for (const [slotId, angle] of getStepRotations(presentation, stepIndex)) {
      rotations.set(slotId, angle);
    }
  }
  return rotations;
}

function getHiddenSliceIndexes(
  presentation: Presentation,
  incoming: ReadonlyMap<SlotId, IncomingWedge>,
): ReadonlyMap<SlotId, ReadonlySet<number>> {
  const hidden = new Map<SlotId, ReadonlySet<number>>();
  if (presentation.phase === "settle") { return hidden; }
  for (const [slotId, wedge] of incoming) {
    hidden.set(slotId, new Set(wedge.indexes));
  }

  if (presentation.phase === "resolve") {
    const step = getPresentationStep(presentation);
    const frame = getPresentationFrame(presentation);
    for (const event of step?.events ?? []) {
      if (event.type !== "transfer") { continue; }
      const source = frame.slots.find((slot) => slot.id === event.sourceSlotId)?.plate;
      if (source == null) { continue; }
      const outgoing = new Set(hidden.get(event.sourceSlotId));
      for (const index of getOutgoingSectorIndexes(source.slices, event.cakeTypeId, event.sliceCount)) {
        outgoing.add(index);
      }
      hidden.set(event.sourceSlotId, outgoing);
    }
  }
  return hidden;
}

function getSectorMotions(
  presentation: Presentation,
  slots: readonly BoardSlot[],
  incoming: ReadonlyMap<SlotId, IncomingWedge>,
  hidden: ReadonlyMap<SlotId, ReadonlySet<number>>,
): ReadonlyMap<SlotId, SectorMotion> {
  const motions = new Map<SlotId, SectorMotion>();
  for (const slot of slots) {
    if (slot.plate === null) { continue; }
    const incomingWedge = incoming.get(slot.id);
    let motion: SectorMotion | undefined;
    if (presentation.phase === "rotate" && incomingWedge !== undefined) {
      motion = getArrivalMotion(slot.plate.slices.length, new Set(incomingWedge.indexes));
    } else if (presentation.phase === "resolve" && incomingWedge === undefined) {
      const outgoing = hidden.get(slot.id);
      if (outgoing !== undefined) { motion = getDepartureMotion(slot.plate.slices.length, outgoing); }
    }
    if (motion !== undefined && hasSectorMotion(motion)) { motions.set(slot.id, motion); }
  }
  return motions;
}

export function buildBoardView(state: Pick<GameState, "slots">, presentation: Presentation | null): BoardView {
  if (presentation === null) {
    return {
      slots: state.slots,
      isAnimating: false,
      stepIndex: 0,
      placedSlotId: null,
      clearingSlotIds: new Set(),
      arrivedSlotIds: new Set(),
      flights: [],
      clearDelays: new Map(),
      clearDurationMs: STEP_TIMING.clearMs,
      plateRotations: new Map(),
      hiddenSliceIndexes: new Map(),
      sectorMotions: new Map(),
    };
  }

  if (presentation.phase === "activate") {
    return {
      ...buildBoardView(getPresentationFrame(presentation), null),
      isAnimating: true,
      stepIndex: presentation.index,
      placedSlotId: presentation.placedSlotId,
    };
  }

  const step = getPresentationStep(presentation);
  const incoming = presentation.phase === "settle" || step === undefined
    ? new Map<SlotId, IncomingWedge>()
    : getIncomingWedges(presentation, presentation.index);
  const clearingSlotIds = new Set<SlotId>();
  const clearDelays = new Map<SlotId, number>();
  const scale = getCascadeScale(presentation, presentation.index);
  const clearStepDelays = presentation.phase === "resolve" && step !== undefined
    ? getClearDelays(step, scale)
    : [];
  let clearIndex = 0;
  for (const event of presentation.phase === "resolve" ? step?.events ?? [] : []) {
    if (event.type === "clear") {
      clearingSlotIds.add(event.slotId);
      clearDelays.set(event.slotId, clearStepDelays[clearIndex] ?? 0);
      clearIndex += 1;
    }
  }

  const slots = getDisplaySlots(presentation, incoming);
  const hiddenSliceIndexes = getHiddenSliceIndexes(presentation, incoming);
  return {
    slots,
    isAnimating: true,
    stepIndex: presentation.index,
    placedSlotId: presentation.phase !== "settle" && presentation.index === 0
      ? presentation.placedSlotId
      : null,
    clearingSlotIds,
    arrivedSlotIds: getArrivedSlotIds(presentation),
    flights: getFlights(presentation, incoming),
    clearDelays,
    clearDurationMs: STEP_TIMING.clearMs * scale,
    plateRotations: getPlateRotations(presentation),
    hiddenSliceIndexes,
    sectorMotions: getSectorMotions(presentation, slots, incoming, hiddenSliceIndexes),
  };
}
