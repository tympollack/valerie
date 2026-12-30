/**
 * Project Valerie: Within-Subject Conviction Z-Score Normalizer
 * File: lib/valerie/convictionZScore.ts
 * Work Item: TASK-VAL-UNIT-TEST-SUITE
 *
 * Normalizes a voter's confidence score (0-100) against their own historical
 * confidence distribution so chronic high-confidence voters do not drown out
 * meaningful personal spikes.
 */

export const PRIMARY_ANCHOR_Z_THRESHOLD = 1.5;

export interface ConvictionZScoreResult {
  zScore: number;
  mean: number;
  stddev: number;
  isPrimaryAnchor: boolean;
  label: "Primary Anchor" | "Standard Civic Stance";
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * Computes within-subject Z-score: (confidence - mean) / stddev.
 * Safely returns zScore: 0 (never NaN or Infinity) for empty, single-item,
 * or zero-variance histories.
 */
export function calculateConvictionZScore(
  confidence: number,
  historicalConfidences: readonly number[]
): ConvictionZScoreResult {
  const clampedConfidence = clampConfidence(confidence);
  const validHistory = historicalConfidences
    .filter((value) => typeof value === "number" && Number.isFinite(value))
    .map(clampConfidence);

  if (validHistory.length === 0) {
    return {
      zScore: 0,
      mean: clampedConfidence,
      stddev: 0,
      isPrimaryAnchor: false,
      label: "Standard Civic Stance",
    };
  }

  const mean =
    validHistory.reduce((sum, value) => sum + value, 0) / validHistory.length;

  if (validHistory.length === 1) {
    return {
      zScore: 0,
      mean: Number(mean.toFixed(4)),
      stddev: 0,
      isPrimaryAnchor: false,
      label: "Standard Civic Stance",
    };
  }

  const variance =
    validHistory.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) /
    validHistory.length;
  const stddev = Math.sqrt(variance);

  if (stddev === 0 || !Number.isFinite(stddev)) {
    return {
      zScore: 0,
      mean: Number(mean.toFixed(4)),
      stddev: 0,
      isPrimaryAnchor: false,
      label: "Standard Civic Stance",
    };
  }

  const rawZ = (clampedConfidence - mean) / stddev;
  const zScore = Number.isFinite(rawZ) ? Number(rawZ.toFixed(4)) : 0;
  const isPrimaryAnchor = zScore >= PRIMARY_ANCHOR_Z_THRESHOLD;

  return {
    zScore,
    mean: Number(mean.toFixed(4)),
    stddev: Number(stddev.toFixed(4)),
    isPrimaryAnchor,
    label: isPrimaryAnchor ? "Primary Anchor" : "Standard Civic Stance",
  };
}
