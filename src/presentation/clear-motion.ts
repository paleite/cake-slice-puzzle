/** Match the SVG plate-clear keyframes and segment timing function. */
export type ClearPose = Readonly<{ scale: number; rotationDegrees: number; alpha: number }>;

function easeClearSegment(progress: number): number {
  // Invert cubic-bezier(.4, 0, .6, 1) in x, then sample its y.
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 24; iteration++) {
    const t = (low + high) / 2;
    const inverse = 1 - t;
    const x = 3 * inverse * inverse * t * .4 + 3 * inverse * t * t * .6 + t * t * t;
    if (x < progress) { low = t; }
    else { high = t; }
  }
  const t = (low + high) / 2;
  return t * t * (3 - 2 * t);
}

export function sampleClearPose(progress: number, reducedMotion: boolean): ClearPose {
  if (reducedMotion || progress <= 0) { return { scale: 1, rotationDegrees: 0, alpha: 1 }; }
  if (progress >= 1) { return { scale: .15, rotationDegrees: 160, alpha: 0 }; }
  if (progress === .3) { return { scale: 1.08, rotationDegrees: -7, alpha: 1 }; }
  if (progress < .3) {
    const eased = easeClearSegment(progress / .3);
    return { scale: 1 + .08 * eased, rotationDegrees: -7 * eased, alpha: 1 };
  }
  const eased = easeClearSegment((progress - .3) / .7);
  return { scale: 1.08 + (.15 - 1.08) * eased, rotationDegrees: -7 + 167 * eased, alpha: 1 - eased };
}
