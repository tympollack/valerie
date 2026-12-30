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

function normalizeMilestone(raw: any): CivicMilestoneStatus {
  const unlocked = Boolean(raw?.unlocked);
  return {
    unlocked,
    unlockedAt: unlocked && typeof raw?.unlocked_at === "string" ? raw.unlocked_at : null,
  };
}

function normalizeProfilePayload(userId: string, raw: any): CivicProfileData {
  if (!raw || typeof raw !== "object") {
    return createEmptyProfile(userId);
  }

  const rawArchetypes = Array.isArray(raw.archetype_breakdown)
    ? raw.archetype_breakdown
    : [];
  const archetypeBreakdown: ArchetypeBreakdownItem[] = rawArchetypes
    .map((item: any) => {
      const name = String(item?.archetype || "");
      const archetype: StanceArchetype = VALID_ARCHETYPES.has(name)
        ? (name as StanceArchetype)
        : "Balanced Inquiry";
      return {
        archetype,
        count: Math.max(0, Math.round(toFiniteNumber(item?.count))),
        percentage: Math.max(0, toFiniteNumber(item?.percentage)),
      };
    })
    .filter((item: ArchetypeBreakdownItem) => item.count > 0);

  const rawDomains = Array.isArray(raw.domain_participation)
    ? raw.domain_participation
    : [];
  const domainParticipation: DomainParticipationItem[] = rawDomains
    .map((item: any) => ({
      domain: String(item?.domain || "GENERAL"),
      count: Math.max(0, Math.round(toFiniteNumber(item?.count))),
      percentage: Math.max(0, toFiniteNumber(item?.percentage)),
    }))
    .filter((item: DomainParticipationItem) => item.count > 0);

  const rawMilestones = raw.milestones && typeof raw.milestones === "object"
    ? raw.milestones
    : {};

  return {
    userId: typeof raw.user_id === "string" ? raw.user_id : userId,
    totalVotes: Math.max(0, Math.round(toFiniteNumber(raw.total_votes))),
    sealedCount: Math.max(0, Math.round(toFiniteNumber(raw.sealed_count))),
    unlockedCount: Math.max(0, Math.round(toFiniteNumber(raw.unlocked_count))),
    meanConfidence: toFiniteNumber(raw.mean_confidence),
    stddevConfidence: toFiniteNumber(raw.stddev_confidence),
    highConvictionCount: Math.max(0, Math.round(toFiniteNumber(raw.high_conviction_count))),
    flagCount: Math.max(0, Math.round(toFiniteNumber(raw.flag_count))),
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

async function fallbackCivicProfileQuery(
  supabase: any,
  userId: string
): Promise<GetUserCivicProfileResult> {
  const target = typeof supabase.schema === "function" ? supabase.schema("valerie") : supabase;

  const [votesRes, flagsRes] = await Promise.all([
    target
      .from("poll_responses")
      .select("id, poll_id, likert_score, confidence_score, cluster_id, h3_res7, h3_hex_index, locked_until, created_at")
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

  const votes: any[] = Array.isArray(votesRes.data) ? votesRes.data : [];
  const flags: any[] = Array.isArray(flagsRes.data) ? flagsRes.data : [];

  if (votes.length === 0 && flags.length === 0) {
    return {
      success: true,
      authenticated: true,
      profile: createEmptyProfile(userId),
    };
  }

  const pollIds = Array.from(new Set(votes.map((v) => v?.poll_id).filter(Boolean)));
  const pollMap = new Map<string, any>();

  if (pollIds.length > 0) {
    const { data: pollsData, error: pollsErr } = await target
      .from("polls")
      .select("id, cluster_id, h3_res7, material_domain")
      .in("id", pollIds);

    if (pollsErr) {
      return {
        success: false,
        authenticated: true,
        profile: null,
        error: pollsErr.message || "Failed to load topic metadata for your profile.",
      };
    }

    for (const p of Array.isArray(pollsData) ? pollsData : []) {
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
  let packetCompletedAt: string | null = null;

  const archetypeCounts = new Map<StanceArchetype, number>();
  const domainCounts = new Map<string, number>();
  const clusterCounts = new Map<string, number>();
  const districtDayCounts = new Map<string, number>();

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

    const poll = pollMap.get(v.poll_id);
    const domain = String(poll?.material_domain || "GENERAL").trim() || "GENERAL";
    domainCounts.set(domain, (domainCounts.get(domain) ?? 0) + 1);

    const clusterId = v.cluster_id || poll?.cluster_id;
    if (clusterId) {
      const next = (clusterCounts.get(clusterId) ?? 0) + 1;
      clusterCounts.set(clusterId, next);
      if (!packetCompletedAt && next >= 3) {
        packetCompletedAt = v.created_at ?? null;
      }
    }

    const h3 = v.h3_res7 || v.h3_hex_index || poll?.h3_res7;
    if (h3 && v.created_at) {
      const dayKey = `${h3}:${String(v.created_at).slice(0, 10)}`;
      const next = (districtDayCounts.get(dayKey) ?? 0) + 1;
      districtDayCounts.set(dayKey, next);
      if (!packetCompletedAt && next >= 3) {
        packetCompletedAt = v.created_at ?? null;
      }
    }
  });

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

    const target =
      typeof (supabase as any).schema === "function"
        ? (supabase as any).schema("valerie")
        : supabase;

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
