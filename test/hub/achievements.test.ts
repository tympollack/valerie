import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  VOTARY_ACHIEVEMENT_KEYS,
  VOTARY_ACHIEVEMENT_DEFINITIONS,
  evaluateVotaryMilestones,
  syncVotaryMilestonesServer,
  emitVotaryMilestonesNonBlocking,
} from "@/lib/hub/achievements";

const mockRpc = vi.fn();
const mockSchema = vi.fn(() => ({
  rpc: mockRpc,
}));
const mockAfter = vi.fn();

vi.mock("next/server", () => ({
  after: (cb: () => unknown) => mockAfter(cb),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    schema: mockSchema,
  })),
}));

describe("lib/hub/achievements", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
  });

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  });

  it("registers all 4 canonical server-verified Votary achievements matching @digitalcanopy/achievements schema", () => {
    expect(VOTARY_ACHIEVEMENT_DEFINITIONS).toHaveLength(4);
    const ids = VOTARY_ACHIEVEMENT_DEFINITIONS.map((d) => d.id);
    expect(ids).toEqual([
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_TEN_DELIBERATIONS,
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_PREMISE_AUDITOR,
    ]);
    for (const def of VOTARY_ACHIEVEMENT_DEFINITIONS) {
      expect(def.appId).toBe("valerie");
      expect(def.serverVerifiedOnly).toBe(true);
    }
  });

  it("evaluates milestone thresholds accurately for first seal, packet complete, measured observer, and premise auditor", () => {
    expect(
      evaluateVotaryMilestones({
        totalVotes: 0,
        packetCompleted: false,
        stddevConfidence: 0,
        flagCount: 0,
      })
    ).toHaveLength(0);

    const firstSealOnly = evaluateVotaryMilestones({
      totalVotes: 1,
      packetCompleted: false,
      stddevConfidence: 0,
      flagCount: 0,
    });
    expect(firstSealOnly.map((u) => u.achievementId)).toEqual([
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
    ]);

    const tenZeroVariance = evaluateVotaryMilestones({
      totalVotes: 10,
      packetCompleted: true,
      stddevConfidence: 0,
      flagCount: 0,
    });
    expect(tenZeroVariance.map((u) => u.achievementId)).toEqual([
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
    ]);

    const allEarned = evaluateVotaryMilestones({
      totalVotes: 12,
      packetCompleted: true,
      stddevConfidence: 14.5,
      flagCount: 2,
    });
    expect(allEarned.map((u) => u.achievementId).sort()).toEqual(
      [
        VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
        VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
        VOTARY_ACHIEVEMENT_KEYS.VOTARY_TEN_DELIBERATIONS,
        VOTARY_ACHIEVEMENT_KEYS.VOTARY_PREMISE_AUDITOR,
      ].sort()
    );
  });

  it("syncs earned milestones idempotently via service_role hub.unlock_achievement RPC", async () => {
    mockRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === "get_user_civic_profile") {
        return {
          data: {
            total_votes: 3,
            stddev_confidence: 12,
            flag_count: 0,
            milestones: {
              PACKET_COMPLETER: { unlocked: true },
            },
          },
          error: null,
        };
      }
      if (fn === "unlock_achievement") {
        return {
          data: { unlocked: true, achievement_key: args.p_achievement_key },
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const result = await syncVotaryMilestonesServer("usr-123", {
      source: "ballot_commit",
    });

    expect(result.synced).toEqual([
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
      VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
    ]);
    expect(result.failed).toEqual([]);
    expect(mockSchema).toHaveBeenCalledWith("valerie");
    expect(mockSchema).toHaveBeenCalledWith("hub");
    expect(mockRpc).toHaveBeenCalledWith("unlock_achievement", {
      p_user_id: "usr-123",
      p_achievement_key: VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
    });
    expect(mockRpc).toHaveBeenCalledWith("unlock_achievement", {
      p_user_id: "usr-123",
      p_achievement_key: VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
    });
  });

  it("handles missing service role config and RPC failures without throwing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const skipped = await syncVotaryMilestonesServer("usr-123");
    expect(skipped.skipped).toBe("service_role_unconfigured");

    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Hub timeout" },
    });

    const failedProfile = await syncVotaryMilestonesServer("usr-123");
    expect(failedProfile.skipped).toBe("profile_rpc_unavailable");

    // Schedules sync via Next.js after() so serverless hosts keep the invocation alive
    mockAfter.mockClear();
    emitVotaryMilestonesNonBlocking("usr-123", { source: "ballot_commit" });
    expect(mockAfter).toHaveBeenCalledTimes(1);
    const scheduledCallback = mockAfter.mock.calls[0][0];
    expect(typeof scheduledCallback).toBe("function");
    await scheduledCallback();

    // Falls back gracefully when after() throws outside a Next.js request scope
    mockAfter.mockImplementationOnce(() => {
      throw new Error("after was called outside a request scope");
    });
    expect(() => emitVotaryMilestonesNonBlocking("usr-123")).not.toThrow();
  });
});
