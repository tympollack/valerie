/**
 * Project Valerie: SunShade Hub Achievement Registry & Non-Blocking Sync
 * File: lib/hub/achievements.ts
 * Story: STORY-VAL-PERSONAL-STATS-PROFILE
 * Task: TASK-VAL-HUB-ACHIEVEMENT-SYNC
 *
 * Registers the 4 canonical server-verified Votary civic milestones using
 * @digitalcanopy/achievements and synchronizes earned unlocks idempotently
 * into hub.user_achievements via the service_role-only hub.unlock_achievement RPC.
 */

import {
  AchievementDefinitionSchema,
  AchievementEvaluator,
  type AchievementDefinition,
  type AchievementUnlockEvent,
} from "@digitalcanopy/achievements";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";

export const VOTARY_ACHIEVEMENT_KEYS = {
  VOTARY_FIRST_SEAL: "valerie:first_ballot_sealed",
  VOTARY_PACKET_COMPLETE: "valerie:packet_complete",
  VOTARY_TEN_DELIBERATIONS: "valerie:ten_deliberations",
  VOTARY_PREMISE_AUDITOR: "valerie:premise_auditor",
} as const;

export type VotaryLegacyAchievementKey = keyof typeof VOTARY_ACHIEVEMENT_KEYS;
export type VotaryAchievementKey =
  (typeof VOTARY_ACHIEVEMENT_KEYS)[VotaryLegacyAchievementKey];

const RAW_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: VOTARY_ACHIEVEMENT_KEYS.VOTARY_FIRST_SEAL,
    appId: "valerie",
    name: "First Ballot Sealed",
    description: "Recorded your first sealed stance in the civic ledger.",
    iconAsset: "scroll-text",
    category: "civic",
    points: 50,
    serverVerifiedOnly: true,
    criteria: {
      type: "threshold",
      metric: "total_votes",
      operator: "gte",
      targetValue: 1,
      scope: "event",
    },
    metadata: {
      legacy_key: "VOTARY_FIRST_SEAL",
      milestone: "FIRST_BALLOT_SEALED",
    },
  },
  {
    id: VOTARY_ACHIEVEMENT_KEYS.VOTARY_PACKET_COMPLETE,
    appId: "valerie",
    name: "District Packet Complete",
    description:
      "Completed three connected measures within a single topic or neighborhood packet.",
    iconAsset: "layers",
    category: "civic",
    points: 100,
    serverVerifiedOnly: true,
    criteria: {
      type: "threshold",
      metric: "packet_completed",
      operator: "gte",
      targetValue: 1,
      scope: "event",
    },
    metadata: {
      legacy_key: "VOTARY_PACKET_COMPLETE",
      milestone: "PACKET_COMPLETER",
    },
  },
  {
    id: VOTARY_ACHIEVEMENT_KEYS.VOTARY_TEN_DELIBERATIONS,
    appId: "valerie",
    name: "Measured Observer",
    description:
      "Weighed ten civic measures with thoughtful variation in certainty.",
    iconAsset: "scale",
    category: "milestone",
    points: 150,
    serverVerifiedOnly: true,
    criteria: {
      type: "all",
      rules: [
        {
          type: "threshold",
          metric: "total_votes",
          operator: "gte",
          targetValue: 10,
          scope: "event",
        },
        {
          type: "threshold",
          metric: "has_confidence_variance",
          operator: "gte",
          targetValue: 1,
          scope: "event",
        },
      ],
    },
    metadata: {
      legacy_key: "VOTARY_TEN_DELIBERATIONS",
      milestone: "MEASURED_DELIBERATOR",
    },
  },
  {
    id: VOTARY_ACHIEVEMENT_KEYS.VOTARY_PREMISE_AUDITOR,
    appId: "valerie",
    name: "Premise Auditor",
    description:
      "Submitted a structured question check to improve ballot clarity.",
    iconAsset: "shield-check",
    category: "civic",
    points: 75,
    serverVerifiedOnly: true,
    criteria: {
      type: "threshold",
      metric: "flag_count",
      operator: "gte",
      targetValue: 1,
      scope: "event",
    },
    metadata: {
      legacy_key: "VOTARY_PREMISE_AUDITOR",
      milestone: "PREMISE_AUDITOR",
    },
  },
];

/**
 * Validated canonical Votary achievement registry conforming to
 * @digitalcanopy/achievements schemas.
 */
export const VOTARY_ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] =
  RAW_DEFINITIONS.map((def) => AchievementDefinitionSchema.parse(def));

export interface VotaryMilestoneMetricsInput {
  totalVotes: number;
  packetCompleted: boolean;
  stddevConfidence: number;
  flagCount: number;
}

export interface SyncVotaryMilestonesResult {
  synced: string[];
  failed: string[];
  skipped?: string;
}

/**
 * Evaluates which canonical Votary achievements are earned for the provided
 * civic participation metrics using @digitalcanopy/achievements.
 */
export function evaluateVotaryMilestones(
  input: VotaryMilestoneMetricsInput,
  context?: Record<string, unknown>
): readonly AchievementUnlockEvent[] {
  const evaluator = new AchievementEvaluator(VOTARY_ACHIEVEMENT_DEFINITIONS);

  return evaluator.recordTelemetry({
    metric: "total_votes",
    value: Math.max(0, Math.floor(input.totalVotes)),
    timestamp: Date.now(),
    appId: "valerie",
    metrics: {
      packet_completed: input.packetCompleted ? 1 : 0,
      has_confidence_variance: input.stddevConfidence > 0 ? 1 : 0,
      flag_count: Math.max(0, Math.floor(input.flagCount)),
    },
    context,
  });
}

function extractMetricsFromProfile(raw: unknown): VotaryMilestoneMetricsInput | null {
  if (!raw || typeof raw !== "object") return null;

  const record = raw as Record<string, unknown>;
  const milestones =
    record.milestones && typeof record.milestones === "object"
      ? (record.milestones as Record<string, unknown>)
      : null;
  const packetMilestone =
    milestones?.PACKET_COMPLETER && typeof milestones.PACKET_COMPLETER === "object"
      ? (milestones.PACKET_COMPLETER as Record<string, unknown>)
      : null;

  const totalVotes = Number(record.total_votes ?? 0);
  const stddevConfidence = Number(record.stddev_confidence ?? 0);
  const flagCount = Number(record.flag_count ?? 0);
  const packetCompleted = Boolean(packetMilestone?.unlocked);

  return {
    totalVotes: Number.isFinite(totalVotes) ? totalVotes : 0,
    packetCompleted,
    stddevConfidence: Number.isFinite(stddevConfidence) ? stddevConfidence : 0,
    flagCount: Number.isFinite(flagCount) ? flagCount : 0,
  };
}

/**
 * Server-only helper that evaluates a citizen's civic profile and idempotently
 * records earned milestones into hub.user_achievements via the service_role
 * hub.unlock_achievement(p_user_id, p_achievement_key) RPC.
 *
 * Uses ON CONFLICT (user_id, achievement_key) DO NOTHING inside the database RPC.
 */
export async function syncVotaryMilestonesServer(
  userId: string,
  context?: Record<string, unknown>
): Promise<SyncVotaryMilestonesResult> {
  if (!userId) {
    return { synced: [], failed: [], skipped: "missing_user_id" };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return { synced: [], failed: [], skipped: "service_role_unconfigured" };
  }

  const adminClient = createSupabaseClient(supabaseUrl, serviceRoleKey);

  const { data: profileRaw, error: profileErr } = await adminClient
    .schema("valerie")
    .rpc("get_user_civic_profile", { p_user_id: userId });

  if (profileErr) {
    console.warn(
      "[Project Valerie] Achievement sync skipped (get_user_civic_profile error):",
      profileErr.message || profileErr
    );
    return { synced: [], failed: [], skipped: "profile_rpc_unavailable" };
  }

  const metrics = extractMetricsFromProfile(profileRaw);
  if (!metrics) {
    return { synced: [], failed: [], skipped: "empty_profile" };
  }

  const unlocks = evaluateVotaryMilestones(metrics, context);
  const synced: string[] = [];
  const failed: string[] = [];

  for (const unlock of unlocks) {
    const { error: unlockErr } = await adminClient
      .schema("hub")
      .rpc("unlock_achievement", {
        p_user_id: userId,
        p_achievement_key: unlock.achievementId,
      });

    if (unlockErr) {
      failed.push(unlock.achievementId);
      console.warn(
        `[Project Valerie] Failed to unlock Hub achievement ${unlock.achievementId}:`,
        unlockErr.message || unlockErr
      );
    } else {
      synced.push(unlock.achievementId);
    }
  }

  return { synced, failed };
}

/**
 * Schedules Hub achievement sync with Next.js after() so serverless hosts
 * keep the invocation alive past the response without blocking, delaying,
 * or rolling back a citizen's ballot commit or premise flag submission.
 */
export function emitVotaryMilestonesNonBlocking(
  userId: string,
  context?: Record<string, unknown>
): void {
  const runSync = async () => {
    try {
      await syncVotaryMilestonesServer(userId, context);
    } catch (err: unknown) {
      console.warn(
        "[Project Valerie] Non-blocking Hub achievement sync warning:",
        err
      );
    }
  };

  try {
    after(runSync);
  } catch {
    // Outside a Next.js request scope (e.g., direct unit test or CLI script)
    void runSync();
  }
}
