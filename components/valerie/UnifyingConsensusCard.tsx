"use client"

import { Handshake } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { RevealGateCommunityResults } from "@/components/valerie/RevealGate"
import type { LocaleSentimentRecord } from "@/app/actions/valerieLocaleActions"
import { cn } from "@/lib/utils"

export const UNIFYING_CONSENSUS_THRESHOLD = 70

export interface CrossClusterAgreementResult {
  agreementPct: number
  dominantDirection: "support" | "oppose"
  participantCount: number
}

export interface UnifyingConsensusCardProps {
  communityResults?: RevealGateCommunityResults | null
  localeRecords?: LocaleSentimentRecord[]
  className?: string
}

/**
 * Computes real recorded cross-cluster agreement strictly from supplied
 * server communityResults or localeRecords. Returns null when data is absent.
 */
export function computeCrossClusterAgreement(
  communityResults?: RevealGateCommunityResults | null,
  localeRecords?: LocaleSentimentRecord[]
): CrossClusterAgreementResult | null {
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

    return {
      agreementPct: Math.round((isSupport ? supportPct : opposePct) * 10) / 10,
      dominantDirection: isSupport ? "support" : "oppose",
      participantCount: communityResults.totalVotes,
    }
  }

  if (Array.isArray(localeRecords) && localeRecords.length >= 2) {
    let totalParticipants = 0
    let supportWeight = 0
    let opposeWeight = 0

    for (const rec of localeRecords) {
      const count = rec.participant_count
      if (count <= 0 || rec.mean_likert == null) continue
      totalParticipants += count
      if (rec.mean_likert > 0) supportWeight += count
      else if (rec.mean_likert < 0) opposeWeight += count
    }

    if (totalParticipants === 0) return null

    const supportPct = (supportWeight / totalParticipants) * 100
    const opposePct = (opposeWeight / totalParticipants) * 100
    const isSupport = supportPct >= opposePct

    return {
      agreementPct: Math.round((isSupport ? supportPct : opposePct) * 10) / 10,
      dominantDirection: isSupport ? "support" : "oppose",
      participantCount: totalParticipants,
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

  if (!result || result.agreementPct < UNIFYING_CONSENSUS_THRESHOLD) {
    return null
  }

  const remainingPct = Math.max(0, Math.round((100 - result.agreementPct) * 10) / 10)
  const directionLabel = result.dominantDirection === "support" ? "shared support" : "shared opposition"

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
              Recorded cross-cluster consensus across {result.participantCount.toLocaleString()} verified responses
            </p>
          </div>
        </div>
        <Badge className="border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 font-mono text-xs font-bold text-emerald-200">
          {result.agreementPct}% {directionLabel}
        </Badge>
      </div>

      <div className="space-y-2.5 text-xs">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-slate-100">
            <span className="font-semibold">Recorded Cross-Cluster Agreement</span>
            <span className="font-mono font-bold text-emerald-300">{result.agreementPct}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
              style={{ width: `${Math.min(100, result.agreementPct)}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-slate-300">
            <span>Dissent / Unresolved Share</span>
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

      <p className="text-[11px] leading-relaxed text-slate-200">
        While headlines often emphasize division, sealed ballots show {result.agreementPct}% convergence in {directionLabel} compared with {remainingPct}% dissent or unresolved positions.
      </p>
    </div>
  )
}
