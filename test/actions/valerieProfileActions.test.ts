import { describe, it, expect, vi, beforeEach } from "vitest";
import { getUserCivicProfileAction } from "@/app/actions/valerieProfileActions";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: () => null,
  })),
  cookies: vi.fn(async () => ({
    getAll: () => [],
    get: () => undefined,
  })),
}));

let mockUser: { id: string } | null = null;
const mockRpc = vi.fn();
const mockVotesQuery = vi.fn();
const mockFlagsQuery = vi.fn();
const mockPollsQuery = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockUser },
        error: mockUser ? null : new Error("Not signed in"),
      })),
    },
    schema: () => ({
      rpc: mockRpc,
      from: (table: string) => {
        if (table === "poll_responses") {
          return {
            select: () => ({
              eq: () => ({
                order: mockVotesQuery,
              }),
            }),
          };
        }
        if (table === "poll_flags") {
          return {
            select: () => ({
              eq: () => ({
                order: mockFlagsQuery,
              }),
            }),
          };
        }
        if (table === "polls") {
          return {
            select: () => ({
              in: mockPollsQuery,
            }),
          };
        }
        return {};
      },
    }),
  })),
}));

describe("getUserCivicProfileAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "usr-citizen-1" };
  });

  it("returns unauthenticated error when no user session exists", async () => {
    mockUser = null;
    const res = await getUserCivicProfileAction();
    expect(res.success).toBe(false);
    expect(res.authenticated).toBe(false);
    expect(res.profile).toBeNull();
  });

  it("normalizes RPC payload cleanly including archetype breakdown and milestones", async () => {
    mockRpc.mockResolvedValue({
      data: {
        user_id: "usr-citizen-1",
        total_votes: 12,
        sealed_count: 2,
        unlocked_count: 10,
        mean_confidence: 74.25,
        stddev_confidence: 14.8,
        high_conviction_count: 3,
        flag_count: 1,
        archetype_breakdown: [
          { archetype: "Bedrock Conviction", count: 5, percentage: 41.7 },
          { archetype: "Deliberate Equilibrium", count: 4, percentage: 33.3 },
          { archetype: "Principled Dissent", count: 3, percentage: 25.0 },
        ],
        domain_participation: [
          { domain: "CIVIC_INFRASTRUCTURE", count: 7, percentage: 58.3 },
          { domain: "HEALTHCARE", count: 5, percentage: 41.7 },
        ],
        milestones: {
          FIRST_BALLOT_SEALED: { unlocked: true, unlocked_at: "2026-11-01T10:00:00.000Z" },
          PACKET_COMPLETER: { unlocked: true, unlocked_at: "2026-11-03T12:00:00.000Z" },
          MEASURED_DELIBERATOR: { unlocked: true, unlocked_at: "2026-11-10T15:00:00.000Z" },
          PREMISE_AUDITOR: { unlocked: true, unlocked_at: "2026-11-12T09:00:00.000Z" },
        },
      },
      error: null,
    });

    const res = await getUserCivicProfileAction();
    expect(mockRpc).toHaveBeenCalledWith("get_user_civic_profile", {
      p_user_id: "usr-citizen-1",
    });
    expect(res.success).toBe(true);
    expect(res.profile).not.toBeNull();
    expect(res.profile?.totalVotes).toBe(12);
    expect(res.profile?.meanConfidence).toBe(74.25);
    expect(res.profile?.highConvictionCount).toBe(3);
    expect(res.profile?.archetypeBreakdown).toHaveLength(3);
    expect(res.profile?.domainParticipation[0].domain).toBe("CIVIC_INFRASTRUCTURE");
    expect(res.profile?.milestones.MEASURED_DELIBERATOR.unlocked).toBe(true);
  });

  it("falls back to RLS-scoped table queries when the RPC is not yet deployed", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function valerie.get_user_civic_profile" },
    });

    const now = Date.now();
    mockVotesQuery.mockResolvedValue({
      data: [
        {
          id: "r1",
          poll_id: "p1",
          likert_score: 2,
          confidence_score: 90,
          cluster_id: "c1",
          locked_until: new Date(now + 3600_000).toISOString(),
          created_at: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "r2",
          poll_id: "p2",
          likert_score: 0,
          confidence_score: 80,
          cluster_id: "c1",
          locked_until: new Date(now - 3600_000).toISOString(),
          created_at: "2026-12-01T11:00:00.000Z",
        },
        {
          id: "r3",
          poll_id: "p3",
          likert_score: -1,
          confidence_score: 70,
          cluster_id: "c1",
          locked_until: new Date(now - 3600_000).toISOString(),
          created_at: "2026-12-01T12:00:00.000Z",
        },
      ],
      error: null,
    });
    mockFlagsQuery.mockResolvedValue({
      data: [{ id: "f1", created_at: "2026-12-02T09:00:00.000Z" }],
      error: null,
    });
    mockPollsQuery.mockResolvedValue({
      data: [
        { id: "p1", cluster_id: "c1", h3_res7: null, material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p2", cluster_id: "c1", h3_res7: null, material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p3", cluster_id: "c1", h3_res7: null, material_domain: "HEALTHCARE" },
      ],
      error: null,
    });

    const res = await getUserCivicProfileAction();
    expect(res.success).toBe(true);
    expect(res.profile?.totalVotes).toBe(3);
    expect(res.profile?.sealedCount).toBe(1);
    expect(res.profile?.unlockedCount).toBe(2);
    expect(res.profile?.meanConfidence).toBe(80);
    expect(res.profile?.milestones.FIRST_BALLOT_SEALED.unlocked).toBe(true);
    expect(res.profile?.milestones.PACKET_COMPLETER.unlocked).toBe(true);
    expect(res.profile?.milestones.MEASURED_DELIBERATOR.unlocked).toBe(false);
    expect(res.profile?.milestones.PREMISE_AUDITOR.unlocked).toBe(true);
  });

  it("propagates non-missing RPC errors instead of masking failures", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "FORBIDDEN: Cannot inspect another citizen civic profile." },
    });

    const res = await getUserCivicProfileAction();
    expect(res.success).toBe(false);
    expect(res.authenticated).toBe(true);
    expect(res.profile).toBeNull();
    expect(res.error).toContain("FORBIDDEN");
  });

  it("does not credit unrelated same-home/same-day votes or response-only clusters as a completed packet", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function valerie.get_user_civic_profile" },
    });

    mockVotesQuery.mockResolvedValue({
      data: [
        {
          id: "r1",
          poll_id: "p1",
          likert_score: 1,
          confidence_score: 70,
          cluster_id: "sent-cluster-1",
          h3_res7: "872a956abffffff",
          locked_until: "2026-12-01T10:00:00.000Z",
          created_at: "2026-12-01T09:00:00.000Z",
        },
        {
          id: "r2",
          poll_id: "p2",
          likert_score: 1,
          confidence_score: 75,
          cluster_id: "sent-cluster-1",
          h3_res7: "872a956abffffff",
          locked_until: "2026-12-01T10:00:00.000Z",
          created_at: "2026-12-01T09:05:00.000Z",
        },
        {
          id: "r3",
          poll_id: "p3",
          likert_score: 1,
          confidence_score: 80,
          cluster_id: "sent-cluster-1",
          h3_res7: "872a956abffffff",
          locked_until: "2026-12-01T10:00:00.000Z",
          created_at: "2026-12-01T09:10:00.000Z",
        },
      ],
      error: null,
    });
    mockFlagsQuery.mockResolvedValue({ data: [], error: null });
    mockPollsQuery.mockResolvedValue({
      data: [
        { id: "p1", cluster_id: "poll-c1", axis_category: null, material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p2", cluster_id: "poll-c2", axis_category: null, material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p3", cluster_id: "poll-c3", axis_category: null, material_domain: "CIVIC_INFRASTRUCTURE" },
      ],
      error: null,
    });

    const res = await getUserCivicProfileAction();
    expect(res.success).toBe(true);
    expect(res.profile?.milestones.PACKET_COMPLETER.unlocked).toBe(false);
    expect(res.profile?.milestones.PACKET_COMPLETER.unlockedAt).toBeNull();
  });

  it("credits axis-only and non-default domain-only packets in the fallback", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function valerie.get_user_civic_profile" },
    });

    mockVotesQuery.mockResolvedValue({
      data: [
        { id: "r1", poll_id: "p1", likert_score: 1, confidence_score: 65, locked_until: "2026-12-01T10:00:00.000Z", created_at: "2026-12-01T09:00:00.000Z" },
        { id: "r2", poll_id: "p2", likert_score: 0, confidence_score: 50, locked_until: "2026-12-01T10:00:00.000Z", created_at: "2026-12-01T09:05:00.000Z" },
        { id: "r3", poll_id: "p3", likert_score: -1, confidence_score: 80, locked_until: "2026-12-01T10:00:00.000Z", created_at: "2026-12-01T09:10:00.000Z" },
      ],
      error: null,
    });
    mockFlagsQuery.mockResolvedValue({ data: [], error: null });
    mockPollsQuery.mockResolvedValue({
      data: [
        { id: "p1", cluster_id: null, axis_category: "grid-reliability", material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p2", cluster_id: null, axis_category: "grid-reliability", material_domain: "CIVIC_INFRASTRUCTURE" },
        { id: "p3", cluster_id: null, axis_category: "grid-reliability", material_domain: "CIVIC_INFRASTRUCTURE" },
      ],
      error: null,
    });

    const axisRes = await getUserCivicProfileAction();
    expect(axisRes.success).toBe(true);
    expect(axisRes.profile?.milestones.PACKET_COMPLETER.unlocked).toBe(true);
    expect(axisRes.profile?.milestones.PACKET_COMPLETER.unlockedAt).toBe("2026-12-01T09:10:00.000Z");

    mockPollsQuery.mockResolvedValue({
      data: [
        { id: "p1", cluster_id: null, axis_category: null, material_domain: "HEALTHCARE" },
        { id: "p2", cluster_id: null, axis_category: null, material_domain: "HEALTHCARE" },
        { id: "p3", cluster_id: null, axis_category: null, material_domain: "HEALTHCARE" },
      ],
      error: null,
    });

    const domainRes = await getUserCivicProfileAction();
    expect(domainRes.success).toBe(true);
    expect(domainRes.profile?.milestones.PACKET_COMPLETER.unlocked).toBe(true);
    expect(domainRes.profile?.milestones.PACKET_COMPLETER.unlockedAt).toBe("2026-12-01T09:10:00.000Z");
  });
});
