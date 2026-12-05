"use client";

import React from "react";
import Link from "next/link";
import {
  Lock,
  Unlock,
  Clock,
  Flag,
  ArrowRight,
  ScrollText,
  Users,
  BarChart3,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getStanceArchetype,
  getStanceArchetypeMeta,
} from "@/lib/valerie/stanceNomenclature";
import type { BallotLedgerEntry } from "@/app/actions/valerieLedgerActions";
import { cn } from "@/lib/utils";

const LIKERT_DISPLAY: Record<
  number,
  { label: string; short: string; badge: string; bar: string }
> = {
  [-2]: {
    label: "Strongly Disagree",
    short: "SD",
    badge: "border-rose-500/40 bg-rose-500/20 text-rose-300",
    bar: "from-rose-500 to-rose-600",
  },
  [-1]: {
    label: "Disagree",
    short: "D",
    badge: "border-amber-500/40 bg-amber-500/20 text-amber-300",
    bar: "from-amber-500 to-amber-600",
  },
  [0]: {
    label: "Neutral",
    short: "N",
    badge: "border-slate-500/40 bg-slate-500/20 text-slate-300",
    bar: "from-slate-500 to-slate-600",
  },
  [1]: {
    label: "Agree",
    short: "A",
    badge: "border-emerald-500/40 bg-emerald-500/20 text-emerald-300",
    bar: "from-emerald-500 to-emerald-600",
  },
  [2]: {
    label: "Strongly Agree",
    short: "SA",
    badge: "border-cyan-500/40 bg-cyan-500/20 text-cyan-300",
    bar: "from-cyan-400 to-cyan-600",
  },
};

const FLAG_LABELS: Record<string, string> = {
  LOADED_FRAMING: "Loaded Framing",
  FALSE_DICHOTOMY: "False Dichotomy",
  DISPUTED_PREMISE: "Disputed Premise",
  LOCALE_MISMATCH: "Locale Mismatch",
};

function formatCountdown(remainingMs: number): string {
  const clamped = Math.max(0, remainingMs);
  const hours = Math.floor(clamped / (1000 * 60 * 60));
  const minutes = Math.floor((clamped % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((clamped % (1000 * 60)) / 1000);
  return [hours, minutes, seconds]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function formatSalience(val: number | null): string {
  if (val === null) return "—";
  return val > 0 ? `+${val.toFixed(2)}` : val.toFixed(2);
}

export interface BallotLedgerCardProps {
  entry: BallotLedgerEntry;
  nowMs: number;
  isMounted: boolean;
}

export function BallotLedgerCard({
  entry,
  nowMs,
  isMounted,
}: BallotLedgerCardProps) {
  const lockTargetMs = new Date(entry.lockedUntil).getTime();
  const remainingMs = Number.isFinite(lockTargetMs)
    ? Math.max(0, lockTargetMs - nowMs)
    : 0;
  const isLocked = !entry.isUnlocked;

  const hasVote =
    entry.likertScore !== null && entry.confidenceScore !== null;
  const likertInfo =
    entry.likertScore !== null ? LIKERT_DISPLAY[entry.likertScore] : null;
  const stanceArchetype = hasVote
    ? getStanceArchetype(entry.likertScore!, entry.confidenceScore!)
    : null;
  const stanceMeta = stanceArchetype
    ? getStanceArchetypeMeta(stanceArchetype)
    : null;

  const formattedVotedDate = isMounted
    ? new Date(entry.votedAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : entry.votedAt.slice(0, 10);

  return (
    <article
      data-testid={`ledger-card-${entry.pollId}`}
      className={cn(
        "min-w-0 space-y-4 rounded-2xl border p-5 backdrop-blur-xl transition-colors",
        isLocked
          ? "border-cyan-500/30 bg-slate-950/85 shadow-[0_0_25px_rgba(6,182,212,0.08)]"
          : "border-emerald-500/30 bg-slate-950/90 shadow-[0_0_25px_rgba(16,185,129,0.08)]"
      )}
    >
      {/* Top Meta & Status Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="border-cyan-500/35 bg-cyan-950/40 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase"
          >
            {entry.axisCategory || "Civic Deliberation"}
          </Badge>

          {isLocked ? (
            <Badge
              variant="outline"
              className="gap-1 border-cyan-500/40 bg-cyan-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300"
            >
              <Lock className="h-3 w-3" />
              <span>Sealed Lockbox</span>
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-500/40 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300"
            >
              <Unlock className="h-3 w-3" />
              <span>Unlocked Receipt</span>
            </Badge>
          )}

          {entry.flagReason && (
            <Badge
              variant="outline"
              className="gap-1 border-amber-500/40 bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300"
            >
              <Flag className="h-3 w-3" />
              <span>{FLAG_LABELS[entry.flagReason] || entry.flagReason}</span>
            </Badge>
          )}

          {entry.isUnlocked && entry.decreeId && (
            <Badge
              variant="outline"
              className="gap-1 border-teal-400/40 bg-teal-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-300"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>Decree {entry.decreeStatus || "SEALED"}</span>
            </Badge>
          )}
        </div>

        <span className="font-mono text-[11px] text-slate-400">
          Committed {formattedVotedDate}
        </span>
      </div>

      {/* Question Headline */}
      <div className="min-w-0 space-y-1">
        <h3 className="text-base font-bold leading-snug text-slate-100 sm:text-lg">
          <Link
            href={`/poll/${entry.pollId}`}
            className="transition-colors hover:text-cyan-300"
          >
            {entry.questionText}
          </Link>
        </h3>
      </div>

      {/* Citizen's Own Committed Coordinates / Premise Challenge */}
      {hasVote && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 sm:grid-cols-3">
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-400">
              Your Sentiment
            </span>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 font-mono text-xs font-bold",
                  likertInfo?.badge
                )}
              >
                {entry.likertScore! > 0
                  ? `+${entry.likertScore}`
                  : entry.likertScore}
              </span>
              <span className="truncate text-xs font-semibold text-slate-200">
                {likertInfo?.label}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-400">
              Your Certainty
            </span>
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-cyan-500/30 bg-cyan-950/60 px-2 py-0.5 font-mono text-xs font-bold text-cyan-300">
                {entry.confidenceScore}%
              </span>
              <span className="text-xs text-slate-300">Conviction</span>
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-400">
              Stance Archetype
            </span>
            <div>
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                  stanceMeta?.badgeClassName
                )}
              >
                {stanceArchetype}
              </span>
            </div>
          </div>
        </div>
      )}

      {entry.comment && (
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 px-3.5 py-2.5 text-xs text-slate-200">
          <span className="block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Your Sealed Rationale
          </span>
          <p className="mt-1 italic text-slate-200">
            &ldquo;{entry.comment}&rdquo;
          </p>
        </div>
      )}

      {entry.suggestedAxisComment && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 px-3.5 py-2.5 text-xs text-slate-200">
          <span className="block text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
            Submitted Missing Perspective / Axis
          </span>
          <p className="mt-1 italic text-slate-200">
            &ldquo;{entry.suggestedAxisComment}&rdquo;
          </p>
        </div>
      )}

      {/* Lockbox Countdown OR Unlocked Community Consensus */}
      {isLocked ? (
        <div
          data-testid={`locked-panel-${entry.pollId}`}
          className="flex flex-col justify-between gap-3 rounded-xl border border-cyan-500/25 bg-gradient-to-r from-cyan-950/35 via-slate-900/80 to-slate-900/60 p-4 sm:flex-row sm:items-center"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <Clock className="h-4 w-4 shrink-0 text-cyan-400" />
              <span>Community Results Unlock In</span>
            </div>
            <p className="text-[11px] text-slate-300">
              Tallies stay blind during your 24h window to prevent bandwagon bias.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              data-testid={`lockbox-countdown-${entry.pollId}`}
              className="rounded-xl border border-cyan-500/40 bg-slate-950/90 px-3.5 py-2 font-mono text-lg font-bold tracking-wider text-cyan-300 tabular-nums shadow-[0_0_15px_rgba(6,182,212,0.15)]"
            >
              {isMounted ? formatCountdown(remainingMs) : "--:--:--"}
            </div>

            <Link href={`/poll/${entry.pollId}`}>
              <Button
                variant="outline"
                className="min-h-[44px] cursor-pointer rounded-xl border-slate-700 bg-slate-900/70 px-3.5 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200"
              >
                <span>Inspect</span>
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div
          data-testid={`unlocked-panel-${entry.pollId}`}
          className="space-y-4 rounded-xl border border-emerald-500/25 bg-slate-900/50 p-4"
        >
          {/* Community Consensus Telemetry */}
          {entry.totalPollVotes !== null && !entry.resultsUnavailable ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 uppercase">
                  <Users className="h-3 w-3 text-emerald-400" />
                  <span>Validated Votes</span>
                </div>
                <div
                  data-testid={`ledger-votes-${entry.pollId}`}
                  className="mt-1 font-mono text-sm font-bold text-slate-100"
                >
                  {entry.totalPollVotes.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 uppercase">
                  <BarChart3 className="h-3 w-3 text-cyan-400" />
                  <span>Weighted Salience</span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-cyan-300">
                  {formatSalience(entry.communityWeightedSalience)}
                </div>
              </div>

              <div className="col-span-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 sm:col-span-1">
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  Mean Certainty
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-emerald-300">
                  {entry.communityMeanConfidence !== null
                    ? `${entry.communityMeanConfidence.toFixed(1)}%`
                    : "—"}
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid={`results-unavailable-${entry.pollId}`}
              className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-3 text-xs text-slate-300"
            >
              <span className="font-semibold text-slate-200">
                Community Aggregates Unavailable
              </span>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Community consensus metrics are withheld until enough unlocked
                votes meet K-anonymity quorum or server totals are available.
              </p>
            </div>
          )}

          {/* Real Marginal Distribution Breakdown (if votes exist) */}
          {entry.bivariateDistribution &&
            entry.bivariateDistribution.length > 0 &&
            (entry.totalPollVotes ?? 0) > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span>Community Sentiment Distribution</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    Mean Likert {formatSalience(entry.communityMeanLikert)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {entry.bivariateDistribution.map((bucket) => {
                    const info = LIKERT_DISPLAY[bucket.likertScore];
                    const isYours = entry.likertScore === bucket.likertScore;
                    return (
                      <div
                        key={bucket.likertScore}
                        className="flex items-center gap-2.5 text-xs"
                      >
                        <span className="w-28 shrink-0 truncate text-right text-[11px] text-slate-300">
                          {info?.label || bucket.likertScore}
                          {isYours && (
                            <span className="ml-1 font-bold text-cyan-400">
                              ★
                            </span>
                          )}
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={cn(
                              "h-full rounded-full bg-gradient-to-r",
                              info?.bar || "from-cyan-400 to-cyan-600"
                            )}
                            style={{ width: `${Math.min(100, Math.max(0, bucket.pctOfTotal))}%` }}
                          />
                        </div>
                        <span className="w-11 shrink-0 text-right font-mono text-[11px] text-slate-300 tabular-nums">
                          {Math.round(bucket.pctOfTotal)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Action Links */}
          {(entry.totalPollVotes !== null && entry.totalPollVotes > 0) ||
          entry.decreeId ? (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {entry.totalPollVotes !== null && entry.totalPollVotes > 0 && (
                <Link href={`/poll/${entry.pollId}`}>
                  <Button
                    className="min-h-[44px] cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 text-xs font-bold text-slate-950 hover:opacity-95"
                  >
                    <span>Explore Poll &amp; Locale Results</span>
                    <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Button>
                </Link>
              )}

              {entry.decreeId && (
                <Link href={`/decree/${entry.decreeId}`}>
                  <Button
                    variant="outline"
                    className="min-h-[44px] cursor-pointer rounded-xl border-teal-500/40 bg-teal-950/40 px-4 text-xs font-semibold text-teal-200 hover:bg-teal-900/50"
                  >
                    <ScrollText className="mr-1.5 h-3.5 w-3.5 text-teal-300" />
                    <span>View Sovereign Decree</span>
                  </Button>
                </Link>
              )}
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}
