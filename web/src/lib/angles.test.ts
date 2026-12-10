import { describe, expect, it } from "vitest";
import { angleAt, flexion } from "./angles";

describe("angleAt", () => {
  it("measures a right angle", () => {
    expect(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(90, 4);
  });

  it("measures a straight line as 180", () => {
    expect(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180, 4);
  });

  it("returns null when a point collapses onto the vertex", () => {
    expect(angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
  });
});

describe("flexion", () => {
  it("is 0 when the joint is straight", () => {
    expect(flexion(180)).toBeCloseTo(0, 4);
  });

  it("grows as the joint bends", () => {
    expect(flexion(120)).toBeCloseTo(60, 4);
  });
});