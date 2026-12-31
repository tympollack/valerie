/**
 * Project Valerie: Personal Civic Profile & Calibration Server Actions
 * File: app/actions/valerieProfileActions.ts
 * Story: STORY-VAL-PERSONAL-STATS-PROFILE
 * Task: TASK-VAL-PERSONAL-STATS-UI
 *
 * Calls valerie.get_user_civic_profile RPC for the authenticated citizen and
 * returns normalized calibration metrics and civic milestone unlock states.
 */

"use server";

import { createClient } from "@/lib/supabase/server";
import { extractSSOToken, validateSSOHandshake } from "@/lib/auth/ssoHandshake";
import { getStanceArchetype, type StanceArchetype } from "@/lib/valerie/stanceNomenclature";
import { findPacketCompletedAt, type PacketVotePollRecord } from "@/lib/valerie/packetCompletion";
import { cookies, headers } from "next/headers";

export type CivicMilestoneKey =
  | "FIRST_BALLOT_SEALED"
  | "PACKET_COMPLETER"
  | "MEASURED_DELIBERATOR"
  | "PREMISE_AUDITOR";

export interface ArchetypeBreakdownItem {
  archetype: StanceArchetype;
  count: number;
  percentage: number;
}

export interface DomainParticipationItem {
  domain: string;
  count: number;
  percentage: number;
}

export interface CivicMilestoneStatus {
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface CivicProfileData {
  userId: string;
  totalVotes: number;
  sealedCount: number;
  unlockedCount: number;
  meanConfidence: number;
  stddevConfidence: number;
  highConvictionCount: number;
  flagCount: number;
  archetypeBreakdown: ArchetypeBreakdownItem[];
  domainParticipation: DomainParticipationItem[];
  milestones: Record<CivicMilestoneKey, CivicMilestoneStatus>;
}

export interface GetUserCivicProfileResult {
  success: boolean;
  authenticated: boolean;
  profile: CivicProfileData | null;
  error?: string;
}

const VALID_ARCHETYPES = new Set<string>([
  "Principled Dissent",
  "Deliberate Equilibrium",
  "Bedrock Conviction",
  "Grounded Skepticism",
  "Balanced Inquiry",
  "Grounded Support",
  "Provisional Concern",
  "Agnostic Observer",
  "Provisional Curiosity",
]);

function createEmptyMilestones(): Record<CivicMilestoneKey, CivicMilestoneStatus> {
  return {
    FIRST_BALLOT_SEALED: { unlocked: false, unlockedAt: null },
    PACKET_COMPLETER: { unlocked: false, unlockedAt: null },
    MEASURED_DELIBERATOR: { unlocked: false, unlockedAt: null },
    PREMISE_AUDITOR: { unlocked: false, unlockedAt: null },
  };
}

function createEmptyProfile(userId: string): CivicProfileData {
  return {
    userId,
    totalVotes: 0,
    sealedCount: 0,
    unlockedCount: 0,
    meanConfidence: 0,
    stddevConfidence: 0,
    highConvictionCount: 0,
    flagCount: 0,
    archetypeBreakdown: [],
    domainParticipation: [],
    milestones: createEmptyMilestones(),
  };
}

function toFiniteNumber(val: unknown, fallback = 0): number {
  if (val == null || val === "") return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" ? (val as Record<string, unknown>) : null;
}

function normalizeMilestone(raw: unknown): CivicMilestoneStatus {
  const record = asRecord(raw);
  const unlocked = Boolean(record?.unlocked);
  return {
    unlocked,
    unlockedAt: unlocked && typeof record?.unlocked_at === "string" ? record.unlocked_at : null,
  };
}

function normalizeProfilePayload(userId: string, raw: unknown): CivicProfileData {
  const record = asRecord(raw);
  if (!record) {
    return createEmptyProfile(userId);
  }

  const rawArchetypes = Array.isArray(record.archetype_breakdown)
    ? record.archetype_breakdown
    : [];
  const archetypeBreakdown: ArchetypeBreakdownItem[] = rawArchetypes
    .map((item: unknown) => {
      const entry = asRecord(item);
      const name = String(entry?.archetype || "");
      const archetype: StanceArchetype = VALID_ARCHETYPES.has(name)
        ? (name as StanceArchetype)
        : "Balanced Inquiry";
      return {
        archetype,
        count: Math.max(0, Math.round(toFiniteNumber(entry?.count))),
        percentage: Math.max(0, toFiniteNumber(entry?.percentage)),
      };
    })
    .filter((item: ArchetypeBreakdownItem) => item.count > 0);

  const rawDomains = Array.isArray(record.domain_participation)
    ? record.domain_participation
    : [];
  const domainParticipation: DomainParticipationItem[] = rawDomains
    .map((item: unknown) => {
      const entry = asRecord(item);
      return {
        domain: String(entry?.domain || "GENERAL"),
        count: Math.max(0, Math.round(toFiniteNumber(entry?.count))),
        percentage: Math.max(0, toFiniteNumber(entry?.percentage)),
      };
    })
    .filter((item: DomainParticipationItem) => item.count > 0);

  const rawMilestones = asRecord(record.milestones) ?? {};

  return {
    userId: typeof record.user_id === "string" ? record.user_id : userId,
    totalVotes: Math.max(0, Math.round(toFiniteNumber(record.total_votes))),
    sealedCount: Math.max(0, Math.round(toFiniteNumber(record.sealed_count))),
    unlockedCount: Math.max(0, Math.round(toFiniteNumber(record.unlocked_count))),
    meanConfidence: toFiniteNumber(record.mean_confidence),
    stddevConfidence: toFiniteNumber(record.stddev_confidence),
    highConvictionCount: Math.max(0, Math.round(toFiniteNumber(record.high_conviction_count))),
    flagCount: Math.max(0, Math.round(toFiniteNumber(record.flag_count))),
    archetypeBreakdown,
    domainParticipation,
    milestones: {
      FIRST_BALLOT_SEALED: normalizeMilestone(rawMilestones.FIRST_BALLOT_SEALED),
      PACKET_COMPLETER: normalizeMilestone(rawMilestones.PACKET_COMPLETER),
      MEASURED_DELIBERATOR: normalizeMilestone(rawMilestones.MEASURED_DELIBERATOR),
      PREMISE_AUDITOR: normalizeMilestone(rawMilestones.PREMISE_AUDITOR),
    },
  };
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    msg.includes("could not find the function") ||
    (msg.includes("get_user_civic_profile") && msg.includes("does not exist"))
  );
}

async function resolveAuthenticatedUser(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string | null;
}> {
  let supabase = await createClient();
  let userId: string | null = null;

  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user?.id) {
      return { supabase, userId: data.user.id };
    }
  } catch {
    // Fall through to SSO token inspection
  }

  try {
    const cookieStore = await cookies();
    let ssoToken = extractSSOToken(cookieStore);

    if (!ssoToken) {
      const headerList = await headers();
      const authHeader = headerList.get("authorization") || headerList.get("Authorization");
      if (authHeader && authHeader.startsWith("Bearer ")) {
        ssoToken = authHeader.slice(7).trim();
      }
    }

    if (ssoToken) {
      const { data: ssoData, error: ssoError } = await supabase.auth.getUser(ssoToken);
      if (!ssoError && ssoData?.user?.id) {
        supabase = await createClient(ssoToken);
        return { supabase, userId: ssoData.user.id };
      }

      const handshake = await validateSSOHandshake(ssoToken, {
        secret: process.env.SUPABASE_JWT_SECRET,
        expectedAudience: "authenticated",
        requireSignature: process.env.NODE_ENV === "production",
      });
      if (handshake.authenticated && handshake.userId) {
        supabase = await createClient(ssoToken);
        userId = handshake.userId;
      }
    }
  } catch {
    // Unauthenticated
  }

  return { supabase, userId };
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

interface RawVoteRow {
  id?: string;
  poll_id?: string | null;
  likert_score?: unknown;
  confidence_score?: unknown;
  locked_until?: string | null;
  created_at?: string | null;
}

interface RawFlagRow {
  id?: string;
  created_at?: string | null;
}

interface RawPollRow {
  id: string;
  cluster_id?: string | null;
  axis_category?: string | null;
  material_domain?: string | null;
}

async function fallbackCivicProfileQuery(
  supabase: SupabaseClient,
  userId: string
): Promise<GetUserCivicProfileResult> {
  const target = supabase.schema("valerie");

  const [votesRes, flagsRes] = await Promise.all([
    target
      .from("poll_responses")
      .select("id, poll_id, likert_score, confidence_score, locked_until, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    target
      .from("poll_flags")
      .select("id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  if (votesRes.error) {
    return {
      success: false,
      authenticated: true,
      profile: null,
      error: votesRes.error.message || "Failed to load your civic participation record.",
    };
  }

  if (flagsRes.error) {
    return {
      success: false,
      authenticated: true,
      profile: null,
      error: flagsRes.error.message || "Failed to load your premise audit history.",
    };
  }

  const votes: RawVoteRow[] = Array.isArray(votesRes.data) ? (votesRes.data as RawVoteRow[]) : [];
  const flags: RawFlagRow[] = Array.isArray(flagsRes.data) ? (flagsRes.data as RawFlagRow[]) : [];

  if (votes.length === 0 && flags.length === 0) {
    return {
      success: true,
      authenticated: true,
      profile: createEmptyProfile(userId),
    };
  }

  const pollIds = Array.from(
    new Set(votes.map((v) => v?.poll_id).filter((id): id is string => typeof id === "string" && id.length > 0))
  );
  const pollMap = new Map<string, RawPollRow>();

  if (pollIds.length > 0) {
    const { data: pollsData, error: pollsErr } = await target
      .from("polls")
      .select("id, cluster_id, axis_category, material_domain")
      .in("id", pollIds);

    if (pollsErr) {
      return {
        success: false,
        authenticated: true,
        profile: null,
        error: pollsErr.message || "Failed to load topic metadata for your profile.",
      };
    }

    for (const p of Array.isArray(pollsData) ? (pollsData as RawPollRow[]) : []) {
      pollMap.set(p.id, p);
    }
  }

  const nowMs = Date.now();
  let sealedCount = 0;
  let unlockedCount = 0;
  let confSum = 0;
  let highConvictionCount = 0;
  let minConf = Infinity;
  let maxConf = -Infinity;
  let measuredDeliberatorAt: string | null = null;

  const archetypeCounts = new Map<StanceArchetype, number>();
  const domainCounts = new Map<string, number>();
  const packetRecords: PacketVotePollRecord[] = [];

  votes.forEach((v, idx) => {
    const conf = toFiniteNumber(v.confidence_score);
    const likert = toFiniteNumber(v.likert_score);
    const lockMs = v.locked_until ? new Date(v.locked_until).getTime() : 0;

    if (Number.isFinite(lockMs) && lockMs > nowMs) sealedCount += 1;
    else unlockedCount += 1;

    confSum += conf;
    if (conf >= 85) highConvictionCount += 1;
    if (conf < minConf) minConf = conf;
    if (conf > maxConf) maxConf = conf;

    if (!measuredDeliberatorAt && idx + 1 >= 10 && maxConf > minConf) {
      measuredDeliberatorAt = v.created_at ?? null;
    }

    const archetype = getStanceArchetype(likert, conf);
    archetypeCounts.set(archetype, (archetypeCounts.get(archetype) ?? 0) + 1);

    const poll = v.poll_id ? pollMap.get(v.poll_id) : undefined;
    const domain = String(poll?.material_domain || "GENERAL").trim() || "GENERAL";
    domainCounts.set(domain, (domainCounts.get(domain) ?? 0) + 1);

    if (poll) {
      packetRecords.push({
        pollId: String(v.poll_id),
        createdAt: typeof v.created_at === "string" ? v.created_at : null,
        pollClusterId: typeof poll.cluster_id === "string" ? poll.cluster_id : null,
        pollAxisCategory: typeof poll.axis_category === "string" ? poll.axis_category : null,
        pollMaterialDomain: typeof poll.material_domain === "string" ? poll.material_domain : null,
      });
    }
  });

  const packetCompletedAt = findPacketCompletedAt(packetRecords);

  const totalVotes = votes.length;
  const meanConfidence = totalVotes > 0 ? Number((confSum / totalVotes).toFixed(2)) : 0;
  const varianceSum = votes.reduce((acc, v) => {
    const diff = toFiniteNumber(v.confidence_score) - meanConfidence;
    return acc + diff * diff;
  }, 0);
  const stddevConfidence = totalVotes > 0 ? Number(Math.sqrt(varianceSum / totalVotes).toFixed(2)) : 0;

  const archetypeBreakdown: ArchetypeBreakdownItem[] = Array.from(archetypeCounts.entries())
    .map(([archetype, count]) => ({
      archetype,
      count,
      percentage: Number(((count * 100) / totalVotes).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count || a.archetype.localeCompare(b.archetype));

  const domainParticipation: DomainParticipationItem[] = Array.from(domainCounts.entries())
    .map(([domain, count]) => ({
      domain,
      count,
      percentage: Number(((count * 100) / totalVotes).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));

  const firstVoteAt = totalVotes > 0 ? (votes[0]?.created_at ?? null) : null;
  const firstFlagAt = flags.length > 0 ? (flags[0]?.created_at ?? null) : null;

  return {
    success: true,
    authenticated: true,
    profile: {
      userId,
      totalVotes,
      sealedCount,
      unlockedCount,
      meanConfidence,
      stddevConfidence,
      highConvictionCount,
      flagCount: flags.length,
      archetypeBreakdown,
      domainParticipation,
      milestones: {
        FIRST_BALLOT_SEALED: {
          unlocked: totalVotes >= 1,
          unlockedAt: firstVoteAt,
        },
        PACKET_COMPLETER: {
          unlocked: Boolean(packetCompletedAt),
          unlockedAt: packetCompletedAt,
        },
        MEASURED_DELIBERATOR: {
          unlocked: totalVotes >= 10 && stddevConfidence > 0,
          unlockedAt: totalVotes >= 10 && stddevConfidence > 0 ? measuredDeliberatorAt : null,
        },
        PREMISE_AUDITOR: {
          unlocked: flags.length >= 1,
          unlockedAt: firstFlagAt,
        },
      },
    },
  };
}

/**
 * Fetches the authenticated citizen's personal civic calibration metrics and
 * Votary milestone achievements via valerie.get_user_civic_profile.
 */
export async function getUserCivicProfileAction(): Promise<GetUserCivicProfileResult> {
  try {
    const { supabase, userId } = await resolveAuthenticatedUser();

    if (!userId) {
      return {
        success: false,
        authenticated: false,
        profile: null,
        error: "Sign in with SunShade Hub to view your personal civic profile.",
      };
    }

    const target = supabase.schema("valerie");

    const { data, error } = await target.rpc("get_user_civic_profile", {
      p_user_id: userId,
    });

    if (error) {
      if (isMissingRpcError(error)) {
        return await fallbackCivicProfileQuery(supabase, userId);
      }
      console.error("[Project Valerie] get_user_civic_profile RPC error:", error);
      return {
        success: false,
        authenticated: true,
        profile: null,
        error: error.message || "Unable to load your civic profile right now.",
      };
    }

    return {
      success: true,
      authenticated: true,
      profile: normalizeProfilePayload(userId, data),
    };
  } catch (err: unknown) {
    console.error("[Project Valerie] Exception in getUserCivicProfileAction:", err);
    return {
      success: false,
      authenticated: false,
      profile: null,
      error: err instanceof Error ? err.message : "Unable to load your civic profile right now.",
    };
  }
}
