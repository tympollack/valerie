"use client"

import { Handshake } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { RevealGateCommunityResults } from "@/components/valerie/RevealGate"
import type { LocaleSentimentRecord } from "@/app/actions/valerieLocaleActions"
import { cn } from "@/lib/utils"

export const UNIFYING_CONSENSUS_THRESHOLD = 70

export interface CrossClusterAgreementResult {
  scope: "cross-cluster" | "poll-wide"
  rawAgreementPct: number
  agreementPct: number
  dominantDirection: "support" | "oppose"
  participantCount: number
  agreeingClusters?: number
  totalClusters?: number
}

export interface UnifyingConsensusCardProps {
  communityResults?: RevealGateCommunityResults | null
  localeRecords?: LocaleSentimentRecord[]
  className?: string
}

/**
 * Computes recorded alignment strictly from supplied server data.
 * - When >= 2 K-anonymous locale clusters are available, computes cross-cluster
 *   alignment requiring BOTH cluster share AND participant share to be >= 70%.
 * - When only pooled poll-wide totals are available, returns scope: "poll-wide"
 *   so pooled votes are never misrepresented as cross-cluster consensus.
 * - Always exposes unrounded `rawAgreementPct` for exact threshold gating.
 */
export function computeCrossClusterAgreement(
  communityResults?: RevealGateCommunityResults | null,
  localeRecords?: LocaleSentimentRecord[]
): CrossClusterAgreementResult | null {
  const eligibleLocales = Array.isArray(localeRecords)
    ? localeRecords.filter(
        (rec) => rec.participant_count >= 10 && rec.mean_likert != null
      )
    : []

  if (eligibleLocales.length >= 2) {
    let totalParticipants = 0
    let supportClusters = 0
    let opposeClusters = 0
    let supportWeight = 0
    let opposeWeight = 0

    for (const rec of eligibleLocales) {
      const count = rec.participant_count
      totalParticipants += count
      if ((rec.mean_likert ?? 0) > 0) {
        supportClusters += 1
        supportWeight += count
      } else if ((rec.mean_likert ?? 0) < 0) {
        opposeClusters += 1
        opposeWeight += count
      }
    }

    if (totalParticipants === 0) return null

    const totalClusters = eligibleLocales.length
    const supportClusterPct = (supportClusters / totalClusters) * 100
    const opposeClusterPct = (opposeClusters / totalClusters) * 100
    const supportWeightPct = (supportWeight / totalParticipants) * 100
    const opposeWeightPct = (opposeWeight / totalParticipants) * 100

    const supportMinPct = Math.min(supportClusterPct, supportWeightPct)
    const opposeMinPct = Math.min(opposeClusterPct, opposeWeightPct)
    const isSupport = supportMinPct >= opposeMinPct
    const rawAgreementPct = isSupport ? supportMinPct : opposeMinPct

    return {
      scope: "cross-cluster",
      rawAgreementPct,
      agreementPct: Math.round(rawAgreementPct * 10) / 10,
      dominantDirection: isSupport ? "support" : "oppose",
      participantCount: totalParticipants,
      agreeingClusters: isSupport ? supportClusters : opposeClusters,
      totalClusters,
    }
  }

  if (communityResults && communityResults.totalVotes > 0) {
    let supportVotes = 0
    let opposeVotes = 0

    for (const bucket of communityResults.distribution) {
      if (bucket.likertScore > 0) supportVotes += bucket.voteCount
      else if (bucket.likertScore < 0) opposeVotes += bucket.voteCount
    }

    const supportPct = (supportVotes / communityResults.totalVotes) * 100
    const opposePct = (opposeVotes / communityResults.totalVotes) * 100
    const isSupport = supportPct >= opposePct
    const rawAgreementPct = isSupport ? supportPct : opposePct

    return {
      scope: "poll-wide",
      rawAgreementPct,
      agreementPct: Math.round(rawAgreementPct * 10) / 10,
      dominantDirection: isSupport ? "support" : "oppose",
      participantCount: communityResults.totalVotes,
    }
  }

  return null
}

export function UnifyingConsensusCard({
  communityResults,
  localeRecords,
  className,
}: UnifyingConsensusCardProps) {
  const result = computeCrossClusterAgreement(communityResults, localeRecords)

  if (!result || result.rawAgreementPct < UNIFYING_CONSENSUS_THRESHOLD) {
    return null
  }

  const remainingPct = Math.max(0, Math.round((100 - result.rawAgreementPct) * 10) / 10)
  const isCrossCluster = result.scope === "cross-cluster"
  const directionNoun = result.dominantDirection === "support" ? "support" : "opposition"

  const badgeText = isCrossCluster
    ? `${result.agreeingClusters}/${result.totalClusters} cohorts lean ${directionNoun}`
    : `${result.agreementPct}% poll-wide ${directionNoun}`

  const barLabel = isCrossCluster
    ? "Cross-Cluster Locale Alignment"
    : `Recorded Poll-Wide ${result.dominantDirection === "support" ? "Support" : "Opposition"}`

  const summaryText = isCrossCluster
    ? `${result.agreeingClusters} of ${result.totalClusters} geographic cohorts lean toward ${directionNoun} (${result.agreementPct}% minimum cohort/participant alignment across ${result.participantCount.toLocaleString()} participants).`
    : `Sealed ballots record ${result.agreementPct}% poll-wide ${directionNoun} compared with ${remainingPct}% opposing or unresolved ballots. Geographic cluster breakdown requires at least two K-anonymous cohorts.`

  return (
    <div
      data-testid="unifying-consensus-card"
      className={cn(
        "space-y-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-5 shadow-[0_0_25px_rgba(16,185,129,0.12)]",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-950/60 text-emerald-300">
            <Handshake className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-100">Where We Agree</h4>
            <p className="text-[11px] text-slate-300">
              {isCrossCluster
                ? `Across ${result.totalClusters} K-anonymous cohorts (${result.participantCount.toLocaleString()} participants)`
                : `Across ${result.participantCount.toLocaleString()} pooled verified ballots`}
            </p>
          </div>
        </div>
        <Badge className="border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 font-mono text-xs font-bold text-emerald-200">
          {badgeText}
        </Badge>
      </div>

      <div className="space-y-2.5 text-xs">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-slate-100">
            <span className="font-semibold">{barLabel}</span>
            <span className="font-mono font-bold text-emerald-300">{result.agreementPct}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
              style={{ width: `${Math.min(100, result.rawAgreementPct)}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-slate-300">
            <span>{isCrossCluster ? "Divergent / Neutral Share" : "Dissent / Unresolved Share"}</span>
            <span className="font-mono font-semibold text-slate-200">{remainingPct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className="h-full rounded-full bg-slate-500/80"
              style={{ width: `${Math.min(100, remainingPct)}%` }}
            />
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-200">{summaryText}</p>
    </div>
  )
}
