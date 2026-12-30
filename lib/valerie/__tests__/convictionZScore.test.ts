import { describe, it, expect } from "vitest";
import {
  PRIMARY_ANCHOR_Z_THRESHOLD,
  calculateConvictionZScore,
} from "@/lib/valerie/convictionZScore";

describe("lib/valerie/convictionZScore (TASK-VAL-UNIT-TEST-SUITE)", () => {
  it("keeps chronic 95% confidence voters near Z = 0.0 (zero-variance safe)", () => {
    const result = calculateConvictionZScore(95, [95, 95, 95, 95]);
    expect(result.zScore).toBe(0);
    expect(Number.isNaN(result.zScore)).toBe(false);
    expect(Number.isFinite(result.zScore)).toBe(true);
    expect(result.stddev).toBe(0);
    expect(result.isPrimaryAnchor).toBe(false);
    expect(result.label).toBe("Standard Civic Stance");

    const nearChronic = calculateConvictionZScore(95, [93, 94, 95, 96, 97]);
    expect(Math.abs(nearChronic.zScore)).toBeLessThan(0.1);
    expect(nearChronic.isPrimaryAnchor).toBe(false);
  });

  it("handles empty, single-element, and NaN history values without NaN or Infinity", () => {
    const empty = calculateConvictionZScore(80, []);
    expect(empty.zScore).toBe(0);
    expect(empty.isPrimaryAnchor).toBe(false);

    const single = calculateConvictionZScore(90, [50]);
    expect(single.zScore).toBe(0);
    expect(single.label).toBe("Standard Civic Stance");

    const dirty = calculateConvictionZScore(75, [Number.NaN, 75, Number.POSITIVE_INFINITY, 75]);
    expect(dirty.zScore).toBe(0);
    expect(Number.isFinite(dirty.zScore)).toBe(true);
  });

  it("flags Primary Anchor when Z >= 1.5 and Standard Civic Stance when Z < 1.5", () => {
    expect(PRIMARY_ANCHOR_Z_THRESHOLD).toBe(1.5);

    // mean = 50, stddev = 10 -> confidence 65 => z = 1.5 exact boundary
    const anchor = calculateConvictionZScore(65, [40, 40, 60, 60]);
    expect(anchor.mean).toBe(50);
    expect(anchor.stddev).toBe(10);
    expect(anchor.zScore).toBe(1.5);
    expect(anchor.isPrimaryAnchor).toBe(true);
    expect(anchor.label).toBe("Primary Anchor");

    // confidence 64 => z = 1.4 < 1.5
    const standard = calculateConvictionZScore(64, [40, 40, 60, 60]);
    expect(standard.zScore).toBe(1.4);
    expect(standard.isPrimaryAnchor).toBe(false);
    expect(standard.label).toBe("Standard Civic Stance");
  });

  it("clamps out-of-range confidence values to [0, 100]", () => {
    const clampedHigh = calculateConvictionZScore(140, [40, 60]);
    expect(clampedHigh.mean).toBe(50);
    expect(clampedHigh.stddev).toBe(10);
    expect(clampedHigh.zScore).toBe(5); // (100 - 50) / 10
    expect(clampedHigh.isPrimaryAnchor).toBe(true);

    const clampedLow = calculateConvictionZScore(-20, [40, 60]);
    expect(clampedLow.zScore).toBe(-5); // (0 - 50) / 10
    expect(clampedLow.isPrimaryAnchor).toBe(false);
  });
});
