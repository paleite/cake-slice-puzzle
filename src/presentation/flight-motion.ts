import { normalizeAngle } from "./plate-geometry";

/** The existing flight spin policy, shared with the offline atlas calibration. */
export function flightSpinTo(spinFrom: number, arrivalAngle: number): number {
  const freeStart = normalizeAngle(arrivalAngle);
  let delta = ((freeStart - spinFrom + 540) % 360) - 180;
  if (Math.abs(delta) < 45) { delta += delta <= 0 ? -360 : 360; }
  return spinFrom + delta;
}

export function flightEase(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

export function flightLift(progress: number): number {
  return 12 * Math.sin(progress * Math.PI);
}
