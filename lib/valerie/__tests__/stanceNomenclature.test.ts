import { describe, it, expect } from "vitest";
import {
  getStanceArchetype,
  getStanceArchetypeMeta,
  getRelativeWeightDescriptor,
  getConfidenceDescription,
  STANCE_BADGE_SPRING,
  type StanceArchetype,
} from "@/lib/valerie/stanceNomenclature";

describe("lib/valerie/stanceNomenclature (TASK-VAL-UNIT-TEST-SUITE)", () => {
  const matrixCases: ReadonlyArray<{
    likert: number;
    confidence: number;
    expected: StanceArchetype;
  }> = [
    { likert: -2, confidence: 90, expected: "Principled Dissent" },
    { likert: 0, confidence: 95, expected: "Deliberate Equilibrium" },
    { likert: 2, confidence: 85, expected: "Bedrock Conviction" },
    { likert: -1, confidence: 55, expected: "Grounded Skepticism" },
    { likert: 0, confidence: 50, expected: "Balanced Inquiry" },
    { likert: 1, confidence: 60, expected: "Grounded Support" },
    { likert: -2, confidence: 20, expected: "Provisional Concern" },
    { likert: 0, confidence: 15, expected: "Agnostic Observer" },
    { likert: 2, confidence: 30, expected: "Provisional Curiosity" },
  ];

  it.each(matrixCases)(
    "maps ($likert, $confidence%) -> '$expected'",
    ({ likert, confidence, expected }) => {
      expect(getStanceArchetype(likert, confidence)).toBe(expected);
      const meta = getStanceArchetypeMeta(expected);
      expect(meta.archetype).toBe(expected);
      expect(meta.badgeClassName.length).toBeGreaterThan(0);
    }
  );

  it("handles confidence boundary thresholds (39/40 and 74/75) and clamping", () => {
    expect(getStanceArchetype(0, 39)).toBe("Agnostic Observer");
    expect(getStanceArchetype(0, 40)).toBe("Balanced Inquiry");
    expect(getStanceArchetype(0, 74)).toBe("Balanced Inquiry");
    expect(getStanceArchetype(0, 75)).toBe("Deliberate Equilibrium");
    expect(getStanceArchetype(2, 150)).toBe("Bedrock Conviction");
    expect(getStanceArchetype(-2, -25)).toBe("Provisional Concern");
  });

  it("returns accurate relative weight descriptors and confidence bands", () => {
    expect(getRelativeWeightDescriptor(50, 1.5)).toBe("Primary Personal Anchor");
    expect(getRelativeWeightDescriptor(85)).toBe("Primary Personal Anchor");
    expect(getRelativeWeightDescriptor(60, 0.5)).toBe("Standard Civic Stance");
    expect(getRelativeWeightDescriptor(40)).toBe("Standard Civic Stance");

    expect(getConfidenceDescription(90).label).toBe("Absolute Conviction");
    expect(getConfidenceDescription(70).label).toBe("Strong Certainty");
    expect(getConfidenceDescription(45).label).toBe("Moderate Lean");
    expect(getConfidenceDescription(15).label).toBe("Tentative / Unsure");

    expect(STANCE_BADGE_SPRING).toEqual({
      type: "spring",
      stiffness: 400,
      damping: 25,
    });
  });
});
