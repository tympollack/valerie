/**
 * Offline Mock Sandbox Seeder (TASK-VAL-SANDBOX-SEED-MOCK)
 * Validates deterministic fixtures in lib/mock/valerieFixtures.ts and writes
 * a local JSON snapshot (.valerie-mock-seed.json) with zero network calls.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type * as ValerieFixturesModule from "../lib/mock/valerieFixtures";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const fixturesUrl = pathToFileURL(path.join(repoRoot, "lib", "mock", "valerieFixtures.ts")).href;
const {
  MOCK_POLLS,
  MOCK_BALLOT_RESPONSES,
  MOCK_PREMISE_FLAGS,
  MOCK_TOOLTIP_CACHE,
  MOCK_LOCALE_ROLLUPS,
  MOCK_COMMUNITY_RESULTS,
  MOCK_SOVEREIGN_DECREE,
  MOCK_REFERENCE_TIMESTAMP,
} = (await import(fixturesUrl)) as typeof ValerieFixturesModule;

const SHA256_REGEX = /^[a-f0-9]{64}$/;
const REQUIRED_TIERS = ["LOCAL", "STATE", "NATIONAL", "GLOBAL"] as const;
const FORBIDDEN_GEO_KEYS = new Set(["lat", "lng", "latitude", "longitude"]);

function assertNoRawGeoKeys(value: unknown, label: string): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoRawGeoKeys(item, `${label}[${index}]`));
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_GEO_KEYS.has(key.toLowerCase())) {
      throw new Error(`Privacy violation: raw geo key "${key}" found in ${label}`);
    }
    assertNoRawGeoKeys(entry, `${label}.${key}`);
  }
}

function validateFixtures(): void {
  const tiers = new Set(MOCK_POLLS.map((p) => p.scope_tier));
  for (const tier of REQUIRED_TIERS) {
    if (!tiers.has(tier)) {
      throw new Error(`Missing mock poll fixture for required tier: ${tier}`);
    }
  }

  const hasLocked = MOCK_BALLOT_RESPONSES.some((r) => !r.isUnlocked);
  const hasUnlocked = MOCK_BALLOT_RESPONSES.some((r) => r.isUnlocked);
  if (!hasLocked || !hasUnlocked) {
    throw new Error("Mock ballot responses must include both locked (<24h) and unlocked (>24h) fixtures.");
  }

  for (const entry of MOCK_TOOLTIP_CACHE) {
    if (!SHA256_REGEX.test(entry.original_text_hash)) {
      throw new Error(`Invalid SHA-256 cache hash for term "${entry.original_text}"`);
    }
  }

  for (const tier of REQUIRED_TIERS) {
    const records = MOCK_LOCALE_ROLLUPS[tier];
    if (!records || records.length === 0) {
      throw new Error(`Missing locale rollup fixture for tier: ${tier}`);
    }
    for (const rec of records) {
      if (rec.participant_count < 10) {
        throw new Error(`K-anonymity violation in ${tier}/${rec.locale_bucket}: ${rec.participant_count} < 10`);
      }
    }
  }

  const consensus = MOCK_SOVEREIGN_DECREE.mrpMetrics.supermajorityScore ?? 0;
  if (consensus < 0.7 || MOCK_SOVEREIGN_DECREE.mrpMetrics.sampleSize < 250) {
    throw new Error("Mock sovereign decree must meet >= 70% consensus and N >= 250 quorum.");
  }
  if (!SHA256_REGEX.test(MOCK_SOVEREIGN_DECREE.merkleRootHash)) {
    throw new Error("Mock sovereign decree merkleRootHash must be a 64-character hex SHA-256 digest.");
  }

  assertNoRawGeoKeys(
    {
      polls: MOCK_POLLS,
      ballotResponses: MOCK_BALLOT_RESPONSES,
      premiseFlags: MOCK_PREMISE_FLAGS,
      localeRollups: MOCK_LOCALE_ROLLUPS,
      sovereignDecree: MOCK_SOVEREIGN_DECREE,
    },
    "mockFixtures"
  );
}

function main(): void {
  validateFixtures();

  const outPath = path.join(repoRoot, ".valerie-mock-seed.json");

  const payload = {
    generatedAt: MOCK_REFERENCE_TIMESTAMP,
    mockMode: true,
    polls: MOCK_POLLS,
    ballotResponses: MOCK_BALLOT_RESPONSES,
    premiseFlags: MOCK_PREMISE_FLAGS,
    tooltipCache: MOCK_TOOLTIP_CACHE,
    localeRollups: MOCK_LOCALE_ROLLUPS,
    communityResults: MOCK_COMMUNITY_RESULTS,
    sovereignDecree: MOCK_SOVEREIGN_DECREE,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");

  console.log(
    [
      "Valerie mock sandbox seeded (zero network calls).",
      `  Output:     .valerie-mock-seed.json`,
      `  Polls:      ${MOCK_POLLS.length} (LOCAL, STATE, NATIONAL, GLOBAL)`,
      `  Ballots:    ${MOCK_BALLOT_RESPONSES.length} (1 locked, 1 unlocked)`,
      `  Flags:      ${MOCK_PREMISE_FLAGS.length}`,
      `  Tooltips:   ${MOCK_TOOLTIP_CACHE.length} (SHA-256 keyed)`,
      `  Decrees:    1 (${MOCK_SOVEREIGN_DECREE.decreeId})`,
    ].join("\n")
  );
}

main();
