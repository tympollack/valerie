import { describe, it, expect, afterEach } from "vitest";
import {
  isValerieMockMode,
  MOCK_POLLS,
  MOCK_BALLOT_RESPONSES,
  MOCK_PREMISE_FLAGS,
  MOCK_TOOLTIP_CACHE,
  MOCK_LOCALE_ROLLUPS,
  MOCK_SOVEREIGN_DECREE,
  getMockActivePacket,
  getMockPollById,
  getMockDecreeById,
} from "@/lib/mock/valerieFixtures";

const SHA256_RE = /^[a-f0-9]{64}$/;

describe("lib/mock/valerieFixtures (TASK-VAL-SANDBOX-SEED-MOCK)", () => {
  const originalFlag = process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;

  afterEach(() => {
    if (originalFlag === undefined) {
      delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    } else {
      process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = originalFlag;
    }
  });

  it("gates mock mode strictly behind NEXT_PUBLIC_VALERIE_MOCK_MODE === 'true'", () => {
    delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    expect(isValerieMockMode()).toBe(false);

    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "false";
    expect(isValerieMockMode()).toBe(false);

    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    expect(isValerieMockMode()).toBe(true);
  });

  it("includes deterministic polls across all 4 geographic scope tiers", () => {
    const tiers = new Set(MOCK_POLLS.map((p) => p.scope_tier));
    expect(tiers).toEqual(new Set(["LOCAL", "STATE", "NATIONAL", "GLOBAL"]));

    const packet = getMockActivePacket();
    expect(packet.anchor_poll?.id).toBe("mock-poll-local-001");
    expect(packet.companion_polls).toHaveLength(2);
    expect(getMockPollById("mock-poll-state-002")?.scope_tier).toBe("STATE");
    expect(getMockPollById("nonexistent")).toBeNull();
  });

  it("includes both locked (<24h) and unlocked (>24h) ballot responses and SHA-256 tooltips", () => {
    expect(MOCK_BALLOT_RESPONSES.some((r) => !r.isUnlocked)).toBe(true);
    expect(MOCK_BALLOT_RESPONSES.some((r) => r.isUnlocked)).toBe(true);

    expect(MOCK_TOOLTIP_CACHE.length).toBeGreaterThanOrEqual(2);
    for (const item of MOCK_TOOLTIP_CACHE) {
      expect(item.original_text_hash).toMatch(SHA256_RE);
    }
  });

  it("enforces K-anonymity (N >= 10) across every locale rollup and omits raw GPS fields", () => {
    for (const tier of ["LOCAL", "STATE", "NATIONAL", "GLOBAL"] as const) {
      expect(MOCK_LOCALE_ROLLUPS[tier].length).toBeGreaterThan(0);
      for (const row of MOCK_LOCALE_ROLLUPS[tier]) {
        expect(row.participant_count).toBeGreaterThanOrEqual(10);
      }
    }

    const serialized = JSON.stringify({
      polls: MOCK_POLLS,
      flags: MOCK_PREMISE_FLAGS,
      rollups: MOCK_LOCALE_ROLLUPS,
    });
    expect(serialized).not.toMatch(/"(lat|lng|latitude|longitude)"/);
  });

  it("provides a valid Sovereign Citizen Decree fixture meeting quorum and Merkle hash rules", () => {
    expect(getMockDecreeById("mock-decree-001")).toBe(MOCK_SOVEREIGN_DECREE);
    expect(getMockDecreeById("unknown")).toBeNull();
    expect(MOCK_SOVEREIGN_DECREE.mrpMetrics.sampleSize).toBeGreaterThanOrEqual(250);
    expect(MOCK_SOVEREIGN_DECREE.mrpMetrics.supermajorityScore).toBeGreaterThanOrEqual(0.7);
    expect(MOCK_SOVEREIGN_DECREE.merkleRootHash).toMatch(SHA256_RE);
  });
});
