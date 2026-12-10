import { describe, expect, it } from "vitest";
import { movingAverage, parabolicPeak, segmentReps, turningPoints } from "./phase";

const FPS = 30;

function cosineSeries(seconds: number, period: number, lo: number, hi: number) {
  const n = Math.round(seconds * FPS) + 1;
  const t = Array.from({ length: n }, (_, i) => i / FPS);
  const mid = (hi + lo) / 2;
  const amp = (hi - lo) / 2;
  const v = t.map((x) => mid - amp * Math.cos((2 * Math.PI * x) / period));
  return { t, v };
}

describe("movingAverage", () => {
  it("attenuates a single-sample spike", () => {
    const out = movingAverage([0, 0, 9, 0, 0], 3);
    expect(out[2]).toBeCloseTo(3, 5);
    expect(out[0]).toBeCloseTo(0, 5);
  });

  it("keeps a constant series", () => {
    expect(movingAverage([5, 5, 5, 5], 3)).toEqual([5, 5, 5, 5]);
  });
});

describe("turningPoints", () => {
  it("finds alternating extrema with enough swing", () => {
    const xs = [0, 10, 40, 10, 0, 30, 10];
    const pts = turningPoints(xs, 20);
    expect(pts).toEqual([
      { i: 2, kind: "max" },
      { i: 4, kind: "min" },
      { i: 5, kind: "max" },
    ]);
  });

  it("ignores noise below the swing threshold", () => {
    const xs = [0, 10, 12, 11, 0];
    expect(turningPoints(xs, 20)).toEqual([]);
  });
});

describe("parabolicPeak", () => {
  it("keeps a symmetric peak", () => {
    expect(parabolicPeak([9, 10, 9], 1)).toBeCloseTo(10, 4);
  });

  it("lifts an asymmetric peak above the sampled value", () => {
    expect(parabolicPeak([8, 10, 9], 1)).toBeGreaterThan(10);
  });
});

describe("segmentReps", () => {
  it("cuts one rep per cycle and reports its range", () => {
    const { t, v } = cosineSeries(4, 1, 10, 110);
    const reps = segmentReps(t, v, 25);

    expect(reps).toHaveLength(3);
    for (const r of reps) {
      expect(r.bottom).toBeLessThan(30);
      expect(r.top).toBeGreaterThan(90);
      expect(r.upSeconds).toBeGreaterThan(0.3);
      expect(r.upSeconds).toBeLessThan(0.8);
    }
  });

  it("returns nothing for a flat signal", () => {
    const t = Array.from({ length: 60 }, (_, i) => i / FPS);
    expect(segmentReps(t, t.map(() => 90), 25)).toEqual([]);
  });

  it("attaches the eccentric half to the rep that preceded it", () => {
    const { t, v } = cosineSeries(4, 1, 10, 110);
    const reps = segmentReps(t, v, 25);
    expect(reps[0].downSeconds).toBeGreaterThan(0.3);
    expect(reps[0].downSeconds).toBeLessThan(0.8);
  });
});