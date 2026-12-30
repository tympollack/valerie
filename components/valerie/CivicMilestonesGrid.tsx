"use client";

import {
  ScrollText,
  Layers,
  Scale,
  ShieldCheck,
  ExternalLink,
  Check,
} from "lucide-react";
import type {
  CivicMilestoneKey,
  CivicMilestoneStatus,
} from "@/app/actions/valerieProfileActions";
import { cn } from "@/lib/utils";

export interface CivicMilestonesGridProps {
  milestones: Record<CivicMilestoneKey, CivicMilestoneStatus>;
  hubUrl?: string;
}

interface MilestoneMeta {
  key: CivicMilestoneKey;
  title: string;
  description: string;
  hint: string;
  Icon: typeof ScrollText;
}

const MILESTONE_DEFINITIONS: readonly MilestoneMeta[] = [
  {
    key: "FIRST_BALLOT_SEALED",
    title: "First Ballot Sealed",
    description: "Recorded your first sealed stance in the civic ledger.",
    hint: "Awarded when you seal your first measure.",
    Icon: ScrollText,
  },
  {
    key: "PACKET_COMPLETER",
    title: "District Packet Complete",
    description:
      "Completed three connected measures within a single topic or neighborhood packet.",
    hint: "Awarded after finishing a three-measure packet.",
    Icon: Layers,
  },
  {
    key: "MEASURED_DELIBERATOR",
    title: "Measured Observer",
    description:
      "Weighed ten civic measures with thoughtful variation in certainty.",
    hint: "Awarded across ten measures with nuanced certainty.",
    Icon: Scale,
  },
  {
    key: "PREMISE_AUDITOR",
    title: "Premise Auditor",
    description:
      "Submitted a structured question check to improve ballot clarity.",
    hint: "Awarded when you flag a question framing for review.",
    Icon: ShieldCheck,
  },
];

function formatEarnedDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function CivicMilestonesGrid({
  milestones,
  hubUrl = "https://hub.sunshade.icu",
}: CivicMilestonesGridProps) {
  const earnedCount = MILESTONE_DEFINITIONS.filter(
    (m) => milestones[m.key]?.unlocked
  ).length;

  return (
    <section
      aria-labelledby="civic-milestones-heading"
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950/75 p-6 backdrop-blur-xl"
    >
      <div className="flex flex-col justify-between gap-2 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h2
            id="civic-milestones-heading"
            className="text-lg font-bold tracking-tight text-slate-100"
          >
            Civic Milestones
          </h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Quiet markers of steady civic participation—earned through
            deliberation, never speed or volume.
          </p>
        </div>

        <span className="shrink-0 font-mono text-xs text-slate-300">
          {earnedCount} of {MILESTONE_DEFINITIONS.length} earned
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {MILESTONE_DEFINITIONS.map(({ key, title, description, hint, Icon }) => {
          const status = milestones[key] ?? { unlocked: false, unlockedAt: null };
          const earnedDate = status.unlocked
            ? formatEarnedDate(status.unlockedAt)
            : null;

          return (
            <article
              key={key}
              className={cn(
                "flex items-start gap-3.5 rounded-xl border p-4 transition-colors",
                status.unlocked
                  ? "border-cyan-500/35 bg-cyan-950/20"
                  : "border-slate-800/90 bg-slate-900/40"
              )}
            >
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
                  status.unlocked
                    ? "border-cyan-400/40 bg-cyan-950/70 text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.18)]"
                    : "border-slate-800 bg-slate-900/80 text-slate-500"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={cn(
                      "text-sm font-semibold",
                      status.unlocked ? "text-slate-100" : "text-slate-400"
                    )}
                  >
                    {title}
                  </h3>
                  {status.unlocked && (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                    >
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      Earned
                    </span>
                  )}
                </div>

                <p
                  className={cn(
                    "text-xs leading-relaxed",
                    status.unlocked ? "text-slate-300" : "text-slate-500"
                  )}
                >
                  {status.unlocked ? description : hint}
                </p>

                {status.unlocked && earnedDate && (
                  <p className="pt-0.5 font-mono text-[11px] text-cyan-300/80">
                    Recorded {earnedDate}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Discreet cross-ecosystem link */}
      <div className="flex items-center justify-end border-t border-slate-800/70 pt-3">
        <a
          href={`${hubUrl.replace(/\/+$/, "")}/dashboard`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-cyan-300"
        >
          <span>View ecosystem-wide achievements on SunShade Hub</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
