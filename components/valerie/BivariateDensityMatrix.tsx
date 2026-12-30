"use client"

import { Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

export interface BivariateGridCell {
  likert: number
  confidenceBand: number
  count: number
}

export interface BivariateLikertMeta {
  label: string
  short: string
  color: string
  bg: string
  text: string
}

export interface BivariateDensityMatrixProps {
  matrix: readonly BivariateGridCell[]
  maxCellCount: number
  totalVotes: number
  confidenceBands: ReadonlyArray<{ band: number; label: string; sub: string }>
  likertInfo: Record<number, BivariateLikertMeta>
  userLikertScore?: number
  userConfidenceBand: number | null
}

export function BivariateDensityMatrix({
  matrix,
  maxCellCount,
  totalVotes,
  confidenceBands,
  likertInfo,
  userLikertScore,
  userConfidenceBand,
}: BivariateDensityMatrixProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
          2D Sentiment × Conviction Density Matrix
        </span>
        <span className="text-[11px] text-slate-400">
          Color intensity = Response density
        </span>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="min-w-[500px] rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
          {confidenceBands.map((bandInfo) => (
            <div key={bandInfo.band} className="flex items-center gap-2">
              <div className="w-24 shrink-0 text-right pr-2">
                <p className="text-[11px] font-mono font-medium text-slate-300">{bandInfo.label}</p>
                <p className="text-[9px] text-slate-400">{bandInfo.sub}</p>
              </div>

              <div className="grid grid-cols-5 gap-2 flex-1">
                {[-2, -1, 0, 1, 2].map((likertVal) => {
                  const cell = matrix.find(
                    (c) => c.likert === likertVal && c.confidenceBand === bandInfo.band
                  )
                  const count = cell ? cell.count : 0
                  const intensityRatio = maxCellCount > 0 ? count / maxCellCount : 0
                  const isUserPoint =
                    userLikertScore !== undefined &&
                    userLikertScore === likertVal &&
                    userConfidenceBand === bandInfo.band

                  return (
                    <div
                      key={likertVal}
                      className={cn(
                        "relative flex h-12 flex-col items-center justify-center rounded-lg border transition-all duration-200",
                        isUserPoint
                          ? "border-cyan-400 ring-2 ring-cyan-400/50 shadow-[0_0_20px_rgba(6,182,212,0.4)] z-10"
                          : "border-slate-800/80 hover:border-slate-700"
                      )}
                      style={{
                        backgroundColor: isUserPoint
                          ? "rgba(6, 182, 212, 0.35)"
                          : `rgba(6, 182, 212, ${Math.max(0.04, intensityRatio * 0.45)})`,
                      }}
                    >
                      <span className="font-mono text-xs font-bold text-slate-100 tabular-nums">
                        {count}
                      </span>
                      <span className="text-[9px] text-cyan-300/80">
                        {Math.round((count / totalVotes) * 100)}%
                      </span>

                      {isUserPoint && (
                        <span className="absolute -top-2.5 bg-cyan-400 text-slate-950 font-extrabold text-[8px] px-1.5 py-0.2 rounded-full uppercase tracking-tighter shadow-md">
                          YOU
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}

          <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
            <div className="w-24 shrink-0 text-right pr-2 text-[10px] font-semibold uppercase text-slate-400">
              Likert →
            </div>
            <div className="grid grid-cols-5 gap-2 flex-1 text-center">
              {[-2, -1, 0, 1, 2].map((val) => (
                <div key={val} className="space-y-0.5">
                  <span className={cn("text-xs font-mono font-bold", likertInfo[val]?.text)}>
                    {val > 0 ? `+${val}` : val}
                  </span>
                  <p className="text-[9px] text-slate-400 truncate">
                    {likertInfo[val]?.short}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
