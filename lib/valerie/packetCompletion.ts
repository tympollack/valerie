/**
 * Project Valerie: Shared Packet Completion Evaluation
 * File: lib/valerie/packetCompletion.ts
 * Story: STORY-VAL-PERSONAL-STATS-PROFILE
 *
 * Matches the poll-level thematic packet membership rules used by
 * valerie.assemble_cluster_packet (shared poll cluster_id, non-empty
 * axis_category, or non-default material_domain) without ever substituting
 * voter H3 home location or sentiment response cluster_id.
 */

export interface PacketVotePollRecord {
  pollId: string;
  createdAt: string | null;
  pollClusterId: string | null;
  pollAxisCategory: string | null;
  pollMaterialDomain: string | null;
}

const DEFAULT_EXCLUDED_DOMAINS = new Set(["CIVIC_INFRASTRUCTURE"]);

function normalizeGroupKey(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseTimeMs(iso: string | null): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

/**
 * Returns the ISO timestamp of the 3rd distinct committed vote completing a
 * qualifying thematic packet (same poll cluster_id, non-empty axis_category,
 * or non-default material_domain), or null if no packet has been completed.
 */
export function findPacketCompletedAt(
  records: readonly PacketVotePollRecord[]
): string | null {
  // Deduplicate by pollId keeping the earliest committed response per poll
  const byPoll = new Map<string, PacketVotePollRecord>();
  for (const record of records) {
    if (!record.pollId) continue;
    const existing = byPoll.get(record.pollId);
    if (!existing || parseTimeMs(record.createdAt) < parseTimeMs(existing.createdAt)) {
      byPoll.set(record.pollId, record);
    }
  }

  const ordered = Array.from(byPoll.values()).sort(
    (a, b) => parseTimeMs(a.createdAt) - parseTimeMs(b.createdAt)
  );

  const clusterCounts = new Map<string, number>();
  const axisCounts = new Map<string, number>();
  const domainCounts = new Map<string, number>();

  for (const record of ordered) {
    const clusterKey = normalizeGroupKey(record.pollClusterId);
    if (clusterKey) {
      const next = (clusterCounts.get(clusterKey) ?? 0) + 1;
      clusterCounts.set(clusterKey, next);
      if (next >= 3) {
        return record.createdAt;
      }
    }

    const axisKey = normalizeGroupKey(record.pollAxisCategory);
    if (axisKey) {
      const next = (axisCounts.get(axisKey) ?? 0) + 1;
      axisCounts.set(axisKey, next);
      if (next >= 3) {
        return record.createdAt;
      }
    }

    const domainKey = normalizeGroupKey(record.pollMaterialDomain);
    if (domainKey && !DEFAULT_EXCLUDED_DOMAINS.has(domainKey.toUpperCase())) {
      const next = (domainCounts.get(domainKey) ?? 0) + 1;
      domainCounts.set(domainKey, next);
      if (next >= 3) {
        return record.createdAt;
      }
    }
  }

  return null;
}
