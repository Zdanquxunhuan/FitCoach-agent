export type Extremum = { i: number; kind: "min" | "max" };

export type Rep = {
  /** Index of the bottom (min flexion) sample. */
  i0: number;
  /** Index of the top (max flexion) sample. */
  i1: number;
  bottom: number;
  top: number;
  upSeconds: number;
  downSeconds?: number;
};

/** Centred moving average; edges clamp to the nearest sample. */
export function movingAverage(xs: number[], k: number): number[] {
  if (k <= 1) return xs.slice();
  const half = Math.floor(k / 2);
  return xs.map((v, i) => {
    let sum = 0;
    for (let j = i - half; j <= i + half; j++) {
      sum += xs[Math.min(xs.length - 1, Math.max(0, j))] ?? v;
    }
    return sum / (2 * half + 1);
  });
}

/**
 * Alternating extrema, each at least `minSwing` away from the previous one.
 * Comparing against the last accepted extremum (not the last sample) keeps a
 * small bump from registering as a peak.
 */
export function turningPoints(xs: number[], minSwing: number): Extremum[] {
  const pts: Extremum[] = [];
  if (xs.length < 3) return pts;
  let last = xs[0];
  let dir: 0 | 1 | -1 = 0;

  for (let i = 1; i < xs.length - 1; i++) {
    const prev = xs[i - 1];
    const cur = xs[i];
    const next = xs[i + 1];
    const isMax = cur >= prev && cur > next;
    const isMin = cur <= prev && cur < next;
    if (!isMax && !isMin) continue;

    if (Math.abs(cur - last) < minSwing) continue;

    if (isMax && dir <= 0) {
      pts.push({ i, kind: "max" });
      dir = 1;
      last = cur;
    } else if (isMin && dir >= 0) {
      pts.push({ i, kind: "min" });
      dir = -1;
      last = cur;
    }
  }
  return pts;
}

/** Sub-sample peak of a parabola through i-1, i, i+1. */
export function parabolicPeak(xs: number[], i: number): number {
  if (i <= 0 || i >= xs.length - 1) return xs[i];
  const a = xs[i - 1];
  const b = xs[i];
  const c = xs[i + 1];
  const den = a - 2 * b + c;
  if (Math.abs(den) < 1e-9) return b;
  const delta = (a - c) / den;
  return b - 0.25 * (a - c) * delta;
}

/**
 * One rep per min -> max pair on the flexion series.
 * The following max -> min half is attached as that rep's eccentric phase.
 */
export function segmentReps(times: number[], flex: number[], minSwing = 25, smooth = 5): Rep[] {
  const s = movingAverage(flex, smooth);
  const pts = turningPoints(s, minSwing);
  const reps: Rep[] = [];

  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    if (a.kind === "min" && b.kind === "max") {
      reps.push({
        i0: a.i,
        i1: b.i,
        bottom: parabolicPeak(s.map((v) => -v), a.i) * -1,
        top: parabolicPeak(s, b.i),
        upSeconds: times[b.i] - times[a.i],
      });
    } else if (a.kind === "max" && b.kind === "min" && reps.length > 0) {
      reps[reps.length - 1].downSeconds = times[b.i] - times[a.i];
    }
  }
  return reps;
}