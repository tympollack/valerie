/**
 * Project Valerie: Citizen Ballot Ledger & Lockbox Status Server Actions
 * File: app/actions/valerieLedgerActions.ts
 * Work Item: [TASK-VAL-LEDGER-RPC] / [STORY-VAL-CITIZEN-LEDGER]
 *
 * Queries valerie.get_user_ballot_ledger to return the authenticated citizen's
 * committed ballots and premise challenges, live lockbox countdown timestamps,
 * and reveal-gated community consensus summaries.
 */

"use server";

import { createClient } from "@/lib/supabase/server";
import { extractSSOToken, validateSSOHandshake } from "@/lib/auth/ssoHandshake";
import { cookies, headers } from "next/headers";

export type ParticipationType = "VOTE" | "CHALLENGE" | "VOTE_AND_CHALLENGE";

export interface LedgerLikertBucket {
  likertScore: number;
  voteCount: number;
  avgConfidence: number;
  pctOfTotal: number;
}

export interface BallotLedgerEntry {
  pollId: string;
  questionText: string;
  axisCategory: string | null;
  materialDomain: string | null;
  scopeTier: string | null;
  targetLocaleCode: string | null;
  pollIsActive: boolean;
  pollCreatedAt: string | null;
  participationType: ParticipationType;
  likertScore: number | null;
  confidenceScore: number | null;
  comment: string | null;
  flagReason: string | null;
  suggestedAxisComment: string | null;
  votedAt: string;
  lockedUntil: string;
  isUnlocked: boolean;
  decreeId: string | null;
  decreeTitle: string | null;
  decreeStatus: string | null;
  totalPollVotes: number | null;
  totalPollFlags: number | null;
  communityMeanLikert: number | null;
  communityMeanConfidence: number | null;
  communityWeightedSalience: number | null;
  bivariateDistribution: LedgerLikertBucket[] | null;
  resultsUnavailable?: boolean;
}

export interface BallotLedgerSummary {
  totalCount: number;
  sealedCount: number;
  unlockedCount: number;
  nextUnlockAt: string | null;
}

export interface GetUserBallotLedgerResult {
  success: boolean;
  authenticated: boolean;
  entries: BallotLedgerEntry[];
  summary: BallotLedgerSummary;
  error?: string;
}

const EMPTY_SUMMARY: BallotLedgerSummary = {
  totalCount: 0,
  sealedCount: 0,
  unlockedCount: 0,
  nextUnlockAt: null,
};

function parseFiniteNumber(val: unknown): number | null {
  if (val == null || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeDistribution(raw: unknown): LedgerLikertBucket[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .map((item: any) => ({
      likertScore: Number(item?.likert_score ?? item?.likertScore ?? 0),
      voteCount: Number(item?.vote_count ?? item?.voteCount ?? 0),
      avgConfidence: Number(item?.avg_confidence ?? item?.avgConfidence ?? 0),
      pctOfTotal: Number(item?.pct_of_total ?? item?.pctOfTotal ?? 0),
    }))
    .filter((b) => Number.isInteger(b.likertScore) && b.likertScore >= -2 && b.likertScore <= 2)
    .sort((a, b) => a.likertScore - b.likertScore);
}

function computeSummary(entries: BallotLedgerEntry[]): BallotLedgerSummary {
  const sealed = entries.filter((e) => !e.isUnlocked);
  const unlockedCount = entries.length - sealed.length;

  let nextUnlockAt: string | null = null;
  let minUnlockMs = Infinity;
  for (const entry of sealed) {
    const ms = new Date(entry.lockedUntil).getTime();
    if (Number.isFinite(ms) && ms < minUnlockMs) {
      minUnlockMs = ms;
      nextUnlockAt = entry.lockedUntil;
    }
  }

  return {
    totalCount: entries.length,
    sealedCount: sealed.length,
    unlockedCount,
    nextUnlockAt,
  };
}

function normalizeLedgerRow(raw: any): BallotLedgerEntry {
  const lockedUntil = String(raw.locked_until || new Date().toISOString());
  const lockMs = new Date(lockedUntil).getTime();
  // Defense-in-depth: never trust unlocked flag if timestamp is still in the future
  const isUnlocked = Boolean(raw.is_unlocked) && (!Number.isFinite(lockMs) || Date.now() > lockMs);

  const rawType = String(raw.participation_type || "VOTE").toUpperCase();
  const participationType: ParticipationType =
    rawType === "CHALLENGE" || rawType === "VOTE_AND_CHALLENGE" ? rawType : "VOTE";

  const totalPollVotes = isUnlocked ? parseFiniteNumber(raw.total_poll_votes) : null;

  return {
    pollId: String(raw.poll_id),
    questionText: String(raw.question_text || "Untitled Civic Proposition"),
    axisCategory: raw.axis_category ?? null,
    materialDomain: raw.material_domain ?? null,
    scopeTier: raw.scope_tier ?? null,
    targetLocaleCode: raw.target_locale_code ?? null,
    pollIsActive: raw.poll_is_active !== false,
    pollCreatedAt: raw.poll_created_at ?? null,
    participationType,
    likertScore: parseFiniteNumber(raw.likert_score),
    confidenceScore: parseFiniteNumber(raw.confidence_score),
    comment: raw.comment ?? null,
    flagReason: raw.flag_reason ?? null,
    suggestedAxisComment: raw.suggested_axis_comment ?? null,
    votedAt: String(raw.voted_at || raw.poll_created_at || new Date().toISOString()),
    lockedUntil,
    isUnlocked,
    // Strictly zero-out community & decree fields while lockbox is active
    decreeId: isUnlocked ? (raw.decree_id ?? null) : null,
    decreeTitle: isUnlocked ? (raw.decree_title ?? null) : null,
    decreeStatus: isUnlocked ? (raw.decree_status ?? null) : null,
    totalPollVotes,
    totalPollFlags: isUnlocked ? parseFiniteNumber(raw.total_poll_flags) : null,
    communityMeanLikert: isUnlocked ? parseFiniteNumber(raw.community_mean_likert) : null,
    communityMeanConfidence: isUnlocked ? parseFiniteNumber(raw.community_mean_confidence) : null,
    communityWeightedSalience: isUnlocked ? parseFiniteNumber(raw.community_weighted_salience) : null,
    bivariateDistribution: isUnlocked ? normalizeDistribution(raw.bivariate_distribution) : null,
    resultsUnavailable: isUnlocked && totalPollVotes === null,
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
    (msg.includes("get_user_ballot_ledger") && msg.includes("does not exist"))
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

/**
 * Fallback ledger query when valerie.get_user_ballot_ledger is pending migration
 * deployment in staging/local. Queries only the caller's own committed rows and
 * uses the reveal-gated valerie.get_poll_results RPC for unlocked entries.
 */
async function fallbackBallotLedgerQuery(
  supabase: any,
  userId: string
): Promise<GetUserBallotLedgerResult> {
  const target = typeof supabase.schema === "function" ? supabase.schema("valerie") : supabase;

  const [votesRes, flagsRes] = await Promise.all([
    target
      .from("poll_responses")
      .select("poll_id, likert_score, confidence_score, comment, locked_until, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    target
      .from("poll_flags")
      .select("poll_id, flag_reason, suggested_axis_comment, locked_until, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  if (votesRes.error) {
    return {
      success: false,
      authenticated: true,
      entries: [],
      summary: EMPTY_SUMMARY,
      error: votesRes.error.message || "Failed to load voter ballot responses.",
    };
  }

  if (flagsRes.error) {
    return {
      success: false,
      authenticated: true,
      entries: [],
      summary: EMPTY_SUMMARY,
      error: flagsRes.error.message || "Failed to load voter premise challenges.",
    };
  }

  const votes = Array.isArray(votesRes.data) ? votesRes.data : [];
  const flags = Array.isArray(flagsRes.data) ? flagsRes.data : [];

  const mergedByPoll = new Map<string, { vote?: any; flag?: any }>();
  for (const v of votes) {
    if (v?.poll_id) mergedByPoll.set(v.poll_id, { vote: v });
  }
  for (const f of flags) {
    if (f?.poll_id) {
      const existing = mergedByPoll.get(f.poll_id) || {};
      mergedByPoll.set(f.poll_id, { ...existing, flag: f });
    }
  }

  const pollIds = Array.from(mergedByPoll.keys());
  if (pollIds.length === 0) {
    return {
      success: true,
      authenticated: true,
      entries: [],
      summary: EMPTY_SUMMARY,
    };
  }

  const { data: pollsData, error: pollsErr } = await target
    .from("polls")
    .select("id, question_text, axis_category, material_domain, scope_tier, target_locale_code, is_active, created_at")
    .in("id", pollIds);

  if (pollsErr) {
    return {
      success: false,
      authenticated: true,
      entries: [],
      summary: EMPTY_SUMMARY,
      error: pollsErr.message || "Failed to load poll metadata for ballot ledger.",
    };
  }

  const pollMap = new Map<string, any>();
  for (const p of Array.isArray(pollsData) ? pollsData : []) {
    pollMap.set(p.id, p);
  }

  const nowMs = Date.now();
  const entries: BallotLedgerEntry[] = [];

  for (const [pollId, { vote, flag }] of mergedByPoll.entries()) {
    const poll = pollMap.get(pollId);
    const voteLock = vote?.locked_until ? new Date(vote.locked_until).getTime() : 0;
    const flagLock = flag?.locked_until ? new Date(flag.locked_until).getTime() : 0;
    const effectiveLockMs = Math.max(voteLock, flagLock);
    const lockedUntil = new Date(effectiveLockMs || nowMs).toISOString();
    const isUnlocked = effectiveLockMs > 0 && nowMs > effectiveLockMs;

    const voteCreated = vote?.created_at ? new Date(vote.created_at).getTime() : 0;
    const flagCreated = flag?.created_at ? new Date(flag.created_at).getTime() : 0;
    const votedAt = new Date(Math.max(voteCreated, flagCreated) || nowMs).toISOString();

    const participationType: ParticipationType =
      vote && flag ? "VOTE_AND_CHALLENGE" : vote ? "VOTE" : "CHALLENGE";

    let totalPollVotes: number | null = null;
    let communityMeanLikert: number | null = null;
    let communityMeanConfidence: number | null = null;
    let communityWeightedSalience: number | null = null;
    let bivariateDistribution: LedgerLikertBucket[] | null = null;
    let decreeId: string | null = null;
    let decreeTitle: string | null = null;
    let decreeStatus: string | null = null;
    let resultsUnavailable = false;

    if (isUnlocked) {
      const [{ data: resultsData, error: resultsErr }, { data: decreeData, error: decreeErr }] =
        await Promise.all([
          target.rpc("get_poll_results", { p_poll_id: pollId }),
          target
            .from("sovereign_decrees")
            .select("id, decree_title, status")
            .eq("poll_id", pollId)
            .maybeSingle(),
        ]);

      if (resultsErr) {
        resultsUnavailable = true;
        console.warn("[Project Valerie] Fallback get_poll_results unavailable:", resultsErr.message || resultsErr);
      } else if (Array.isArray(resultsData) && resultsData.length > 0) {
        const buckets = normalizeDistribution(resultsData) || [];
        const total = buckets.reduce((sum, b) => sum + b.voteCount, 0);
        if (total > 0) {
          totalPollVotes = total;
          bivariateDistribution = buckets;
          const likertSum = buckets.reduce((sum, b) => sum + b.likertScore * b.voteCount, 0);
          const confWeightSum = buckets.reduce((sum, b) => sum + b.avgConfidence * b.voteCount, 0);
          const weightedLikertSum = buckets.reduce(
            (sum, b) => sum + b.likertScore * b.avgConfidence * b.voteCount,
            0
          );
          communityMeanLikert = Number((likertSum / total).toFixed(4));
          communityMeanConfidence = Number((confWeightSum / total).toFixed(2));
          communityWeightedSalience =
            confWeightSum > 0 ? Number((weightedLikertSum / confWeightSum).toFixed(4)) : null;
        } else {
          resultsUnavailable = true;
        }
      } else {
        resultsUnavailable = true;
      }

      if (!decreeErr && decreeData) {
        decreeId = decreeData.id ?? null;
        decreeTitle = decreeData.decree_title ?? null;
        decreeStatus = decreeData.status ?? null;
      }
    }

    entries.push({
      pollId,
      questionText: poll?.question_text || "Archived Civic Proposition",
      axisCategory: poll?.axis_category ?? null,
      materialDomain: poll?.material_domain ?? null,
      scopeTier: poll?.scope_tier ?? null,
      targetLocaleCode: poll?.target_locale_code ?? null,
      pollIsActive: poll?.is_active !== false,
      pollCreatedAt: poll?.created_at ?? null,
      participationType,
      likertScore: vote ? parseFiniteNumber(vote.likert_score) : null,
      confidenceScore: vote ? parseFiniteNumber(vote.confidence_score) : null,
      comment: vote?.comment ?? null,
      flagReason: flag?.flag_reason ?? null,
      suggestedAxisComment: flag?.suggested_axis_comment ?? null,
      votedAt,
      lockedUntil,
      isUnlocked,
      decreeId,
      decreeTitle,
      decreeStatus,
      totalPollVotes,
      totalPollFlags: null,
      communityMeanLikert,
      communityMeanConfidence,
      communityWeightedSalience,
      bivariateDistribution,
      resultsUnavailable,
    });
  }

  entries.sort((a, b) => new Date(b.votedAt).getTime() - new Date(a.votedAt).getTime());

  return {
    success: true,
    authenticated: true,
    entries,
    summary: computeSummary(entries),
  };
}

/**
 * Fetches the authenticated citizen's ballot ledger and lockbox statuses
 * via valerie.get_user_ballot_ledger.
 */
export async function getUserBallotLedgerAction(): Promise<GetUserBallotLedgerResult> {
  try {
    const { supabase, userId } = await resolveAuthenticatedUser();

    if (!userId) {
      return {
        success: false,
        authenticated: false,
        entries: [],
        summary: EMPTY_SUMMARY,
        error: "AUTH_REQUIRED: Sign in with SunShade Hub to view your ballot ledger.",
      };
    }

    const target =
      typeof (supabase as any).schema === "function"
        ? (supabase as any).schema("valerie")
        : supabase;

    const { data, error } = await target.rpc("get_user_ballot_ledger", {
      p_user_id: userId,
    });

    if (error) {
      if (isMissingRpcError(error)) {
        return await fallbackBallotLedgerQuery(supabase, userId);
      }
      console.error("[Project Valerie] get_user_ballot_ledger RPC error:", error);
      return {
        success: false,
        authenticated: true,
        entries: [],
        summary: EMPTY_SUMMARY,
        error: error.message || "Failed to load ballot ledger.",
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const entries = rows
      .map(normalizeLedgerRow)
      .sort((a, b) => new Date(b.votedAt).getTime() - new Date(a.votedAt).getTime());

    return {
      success: true,
      authenticated: true,
      entries,
      summary: computeSummary(entries),
    };
  } catch (err: unknown) {
    console.error("[Project Valerie] Exception in getUserBallotLedgerAction:", err);
    return {
      success: false,
      authenticated: false,
      entries: [],
      summary: EMPTY_SUMMARY,
      error: err instanceof Error ? err.message : "Failed to load ballot ledger.",
    };
  }
}
