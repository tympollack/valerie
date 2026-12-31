"use client";

import Link from "next/link";
import { Compass, Lock, Unlock, Anchor, ArrowRight } from "lucide-react";
import type { CivicProfileData } from "@/app/actions/valerieProfileActions";
import { getStanceArchetypeMeta } from "@/lib/valerie/stanceNomenclature";
import { cn } from "@/lib/utils";

export interface CivicCalibrationCardProps {
  profile: CivicProfileData;
}

const ARCHETYPE_BAR_COLORS: Record<string, string> = {
  "Bedrock Conviction": "bg-cyan-400",
  "Deliberate Equilibrium": "bg-violet-400",
  "Principled Dissent": "bg-amber-400",
  "Grounded Support": "bg-emerald-400",
  "Balanced Inquiry": "bg-slate-400",
  "Grounded Skepticism": "bg-amber-500/80",
  "Provisional Curiosity": "bg-cyan-500/70",
  "Agnostic Observer": "bg-slate-500/70",
  "Provisional Concern": "bg-amber-500/60",
};

function formatDomainLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function CivicCalibrationCard({ profile }: CivicCalibrationCardProps) {
  const {
    totalVotes,
    sealedCount,
    unlockedCount,
    meanConfidence,
    highConvictionCount,
    archetypeBreakdown,
    domainParticipation,
  } = profile;

  const roundedCertainty = Math.round(meanConfidence);
  const measureWord = totalVotes === 1 ? "civic measure" : "civic measures";

  if (totalVotes === 0) {
    return (
      <section
        aria-labelledby="civic-calibration-heading"
        className="space-y-5 rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-6 shadow-[0_0_30px_rgba(6,182,212,0.08)] backdrop-blur-xl"
      >
        <div className="space-y-1">
          <h2
            id="civic-calibration-heading"
            className="text-lg font-bold tracking-tight text-slate-100"
          >
            Your Civic Calibration
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Once you seal your first ballot, this page will quietly reflect how
            you weigh civic questions over time—no scores to chase, just a clear
            mirror of your participation.
          </p>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/50 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-950/50 text-cyan-300">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-100">
                No sealed ballots yet
              </p>
              <p className="text-xs text-slate-400">
                Take your time with an open question when you are ready.
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/60 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-900/60"
          >
            <span>Browse Deliberations</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="civic-calibration-heading"
      className="space-y-6 rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-6 shadow-[0_0_30px_rgba(6,182,212,0.08)] backdrop-blur-xl"
    >
      {/* Heading & Plain-Spoken Certainty Readout */}
      <div className="space-y-2 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="civic-calibration-heading"
            className="text-lg font-bold tracking-tight text-slate-100"
          >
            Your Civic Calibration
          </h2>
          <Link
            href="/my-ballots"
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200"
          >
            <span>View ballot ledger</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        <p className="text-base leading-relaxed text-slate-200">
          Your typical certainty sits at{" "}
          <span className="font-semibold text-cyan-300">
            {roundedCertainty}%
          </span>{" "}
          across{" "}
          <span className="font-semibold text-slate-100">
            {totalVotes} {measureWord}
          </span>
          .
        </p>

        {/* Quiet ballot counts */}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1">
            <Lock className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            <span>{sealedCount} sealed</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1">
            <Unlock
              className="h-3.5 w-3.5 text-emerald-400"
              aria-hidden="true"
            />
            <span>{unlockedCount} revealed</span>
          </span>
          {highConvictionCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-950/40 px-3 py-1 text-cyan-200">
              <Anchor className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              <span>
                {highConvictionCount} high-conviction{" "}
                {highConvictionCount === 1 ? "anchor" : "anchors"}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Stance Archetype Distribution */}
      <div className="space-y-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-100">
            How Your Stances Tend to Read
          </h3>
          <p className="text-xs text-slate-400">
            A reflection of how you pair agreement and personal certainty across
            the questions you have answered.
          </p>
        </div>

        <div className="space-y-3">
          {archetypeBreakdown.map((item) => {
            const meta = getStanceArchetypeMeta(item.archetype);
            const barColor =
              ARCHETYPE_BAR_COLORS[item.archetype] || "bg-cyan-400";
            const pct = Math.min(100, Math.max(0, item.percentage));

            return (
              <div key={item.archetype} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className={cn("font-semibold", meta.textColorClassName)}>
                      {item.archetype}
                    </span>
                    <span className="ml-2 hidden text-slate-400 sm:inline">
                      {meta.description}
                    </span>
                  </div>
                  <div className="shrink-0 font-mono text-slate-200">
                    <span>{Math.round(pct)}%</span>
                    <span className="ml-1.5 text-slate-400">
                      ({item.count})
                    </span>
                  </div>
                </div>

                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-900"
                  role="img"
                  aria-label={`${item.archetype}: ${Math.round(pct)} percent (${item.count} ${item.count === 1 ? "ballot" : "ballots"})`}
                >
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      barColor
                    )}
                    style={{ width: `${Math.max(pct, 3)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Topic Domain Participation */}
      {domainParticipation.length > 0 && (
        <div className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-100">
              Topics You Have Weighed
            </h3>
            <p className="text-xs text-slate-400">
              Civic areas where you have added your voice.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {domainParticipation.map((item) => (
              <span
                key={item.domain}
                className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-200"
              >
                <span className="font-medium">
                  {formatDomainLabel(item.domain)}
                </span>
                <span className="rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  {item.count}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
