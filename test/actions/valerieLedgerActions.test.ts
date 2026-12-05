import { describe, it, expect, vi, beforeEach } from "vitest";
import { getUserBallotLedgerAction } from "@/app/actions/valerieLedgerActions";

let mockUser: any = { id: "user-citizen-1" };
let mockRpcHandlers: Record<string, (args: any) => any> = {};
let mockTableHandlers: Record<string, any> = {};

const mockRpc = vi.fn(async (fn: string, args: any) => {
  if (mockRpcHandlers[fn]) {
    return mockRpcHandlers[fn](args);
  }
  return { data: [], error: null };
});

const mockFrom = vi.fn((table: string) => {
  if (mockTableHandlers[table]) {
    return mockTableHandlers[table];
  }
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        order: vi.fn(async () => ({ data: [], error: null })),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      })),
      in: vi.fn(async () => ({ data: [], error: null })),
    })),
  };
});

const mockSchema = vi.fn(() => ({
  rpc: mockRpc,
  from: mockFrom,
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ getAll: () => [], get: () => undefined })),
  headers: vi.fn(async () => ({ get: () => null })),
}));

vi.mock("@/lib/auth/ssoHandshake", () => ({
  extractSSOToken: vi.fn(() => null),
  validateSSOHandshake: vi.fn(async () => ({ authenticated: false, userId: null })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockUser },
        error: mockUser ? null : new Error("No session"),
      })),
    },
    schema: mockSchema,
    rpc: mockRpc,
    from: mockFrom,
  })),
}));

describe("valerieLedgerActions: getUserBallotLedgerAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "user-citizen-1" };
    mockRpcHandlers = {};
    mockTableHandlers = {};
  });

  it("rejects unauthenticated callers cleanly without querying the database", async () => {
    mockUser = null;
    const res = await getUserBallotLedgerAction();

    expect(res.success).toBe(false);
    expect(res.authenticated).toBe(false);
    expect(res.entries).toEqual([]);
    expect(res.summary.totalCount).toBe(0);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("returns sealed lockbox and unlocked receipt entries with zero leakage on locked rows", async () => {
    const futureLock = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const pastLock = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

    mockRpcHandlers.get_user_ballot_ledger = () => ({
      data: [
        {
          poll_id: "poll-locked-1",
          question_text: "Should transit fares be subsidized?",
          axis_category: "Transit Policy",
          participation_type: "VOTE",
          likert_score: 2,
          confidence_score: 85,
          comment: "Strong support for commuter relief.",
          voted_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
          locked_until: futureLock,
          // Even if backend returned community fields or spoofed unlocked flag, TS guard must seal them
          is_unlocked: true,
          total_poll_votes: 99,
          community_mean_likert: 1.4,
          decree_id: "decree-should-hide",
          bivariate_distribution: [{ likert_score: 2, vote_count: 99, avg_confidence: 80, pct_of_total: 100 }],
        },
        {
          poll_id: "poll-unlocked-2",
          question_text: "Should municipal solar roofs be mandated on new warehouses?",
          axis_category: "Energy Infrastructure",
          participation_type: "VOTE",
          likert_score: 1,
          confidence_score: 70,
          voted_at: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
          locked_until: pastLock,
          is_unlocked: true,
          decree_id: "decree-123",
          decree_title: "Warehouse Solar Mandate Decree",
          decree_status: "SEALED",
          total_poll_votes: 310,
          total_poll_flags: 4,
          community_mean_likert: 1.15,
          community_mean_confidence: 76.5,
          community_weighted_salience: 1.24,
          bivariate_distribution: [
            { likert_score: -2, vote_count: 10, avg_confidence: 55, pct_of_total: 3.2 },
            { likert_score: 1, vote_count: 150, avg_confidence: 78, pct_of_total: 48.4 },
            { likert_score: 2, vote_count: 150, avg_confidence: 82, pct_of_total: 48.4 },
          ],
        },
      ],
      error: null,
    });

    const res = await getUserBallotLedgerAction();

    expect(mockSchema).toHaveBeenCalledWith("valerie");
    expect(mockRpc).toHaveBeenCalledWith("get_user_ballot_ledger", {
      p_user_id: "user-citizen-1",
    });

    expect(res.success).toBe(true);
    expect(res.authenticated).toBe(true);
    expect(res.summary).toEqual({
      totalCount: 2,
      sealedCount: 1,
      unlockedCount: 1,
      nextUnlockAt: futureLock,
    });

    const lockedEntry = res.entries.find((e) => e.pollId === "poll-locked-1")!;
    expect(lockedEntry.isUnlocked).toBe(false);
    expect(lockedEntry.totalPollVotes).toBeNull();
    expect(lockedEntry.communityMeanLikert).toBeNull();
    expect(lockedEntry.decreeId).toBeNull();
    expect(lockedEntry.bivariateDistribution).toBeNull();

    const unlockedEntry = res.entries.find((e) => e.pollId === "poll-unlocked-2")!;
    expect(unlockedEntry.isUnlocked).toBe(true);
    expect(unlockedEntry.totalPollVotes).toBe(310);
    expect(unlockedEntry.communityWeightedSalience).toBe(1.24);
    expect(unlockedEntry.decreeTitle).toBe("Warehouse Solar Mandate Decree");
    expect(unlockedEntry.bivariateDistribution).toHaveLength(3);
  });

  it("falls back cleanly when get_user_ballot_ledger RPC is missing in schema cache", async () => {
    const pastLock = new Date(Date.now() - 3600 * 1000).toISOString();
    const futureLock = new Date(Date.now() + 3600 * 1000).toISOString();

    mockRpcHandlers.get_user_ballot_ledger = () => ({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function valerie.get_user_ballot_ledger" },
    });

    mockRpcHandlers.get_poll_results = () => ({
      data: [
        { likert_score: 1, vote_count: 12, avg_confidence: 80, pct_of_total: 60 },
        { likert_score: -1, vote_count: 8, avg_confidence: 60, pct_of_total: 40 },
      ],
      error: null,
    });

    mockTableHandlers = {
      poll_responses: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  poll_id: "poll-fb-unlocked",
                  likert_score: 1,
                  confidence_score: 80,
                  comment: null,
                  locked_until: pastLock,
                  created_at: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
                },
              ],
              error: null,
            })),
          })),
        })),
      },
      poll_flags: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  poll_id: "poll-fb-locked",
                  flag_reason: "FALSE_DICHOTOMY",
                  suggested_axis_comment: "Need hybrid option",
                  locked_until: futureLock,
                  created_at: new Date(Date.now() - 1000).toISOString(),
                },
              ],
              error: null,
            })),
          })),
        })),
      },
      polls: {
        select: vi.fn(() => ({
          in: vi.fn(async () => ({
            data: [
              { id: "poll-fb-unlocked", question_text: "Unlocked Poll?", is_active: true },
              { id: "poll-fb-locked", question_text: "Locked Challenge Poll?", is_active: true },
            ],
            error: null,
          })),
        })),
      },
      sovereign_decrees: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
      },
    };

    const res = await getUserBallotLedgerAction();

    expect(res.success).toBe(true);
    expect(res.entries).toHaveLength(2);
    expect(res.summary.sealedCount).toBe(1);
    expect(res.summary.unlockedCount).toBe(1);

    const unlocked = res.entries.find((e) => e.pollId === "poll-fb-unlocked")!;
    expect(unlocked.totalPollVotes).toBe(20);
    expect(unlocked.bivariateDistribution).toHaveLength(2);

    const locked = res.entries.find((e) => e.pollId === "poll-fb-locked")!;
    expect(locked.participationType).toBe("CHALLENGE");
    expect(locked.flagReason).toBe("FALSE_DICHOTOMY");
    expect(locked.totalPollVotes).toBeNull();
  });

  it("marks unlocked fallback entries as resultsUnavailable instead of zero when get_poll_results fails or returns empty", async () => {
    const pastLock = new Date(Date.now() - 3600 * 1000).toISOString();

    mockRpcHandlers.get_user_ballot_ledger = () => ({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function valerie.get_user_ballot_ledger" },
    });

    mockRpcHandlers.get_poll_results = () => ({
      data: null,
      error: { code: "P0001", message: "NO_VOTE_RECORDED" },
    });

    mockTableHandlers = {
      poll_responses: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      },
      poll_flags: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  poll_id: "poll-challenge-only",
                  flag_reason: "LOADED_FRAMING",
                  suggested_axis_comment: "Biased wording",
                  locked_until: pastLock,
                  created_at: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
                },
              ],
              error: null,
            })),
          })),
        })),
      },
      polls: {
        select: vi.fn(() => ({
          in: vi.fn(async () => ({
            data: [{ id: "poll-challenge-only", question_text: "Loaded Question?", is_active: true }],
            error: null,
          })),
        })),
      },
      sovereign_decrees: {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
      },
    };

    const res = await getUserBallotLedgerAction();
    expect(res.success).toBe(true);
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].totalPollVotes).toBeNull();
    expect(res.entries[0].resultsUnavailable).toBe(true);
  });

  it("fails explicitly on unexpected database errors instead of returning fake empty data", async () => {
    mockRpcHandlers.get_user_ballot_ledger = () => ({
      data: null,
      error: { code: "42501", message: "permission denied for schema valerie" },
    });

    const res = await getUserBallotLedgerAction();

    expect(res.success).toBe(false);
    expect(res.authenticated).toBe(true);
    expect(res.error).toContain("permission denied");
  });
});
