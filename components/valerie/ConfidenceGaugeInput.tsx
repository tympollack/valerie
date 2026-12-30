"use client"

import { HelpCircle } from "lucide-react"
import { ValerieTooltip } from "@/components/valerie/ValerieTooltip"
import { getConfidenceDescription } from "@/lib/valerie/stanceNomenclature"
import { cn } from "@/lib/utils"

export interface ConfidenceGaugeInputProps {
  confidenceScore: number
  onChange: (value: number) => void
}

export function ConfidenceGaugeInput({
  confidenceScore,
  onChange,
}: ConfidenceGaugeInputProps) {
  const confidenceTier = getConfidenceDescription(confidenceScore)

  return (
    <div className="space-y-5 rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-6 shadow-[0_0_25px_rgba(6,182,212,0.08)] backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <span>2. Certainty &amp; Importance (Confidence Axis)</span>
            <ValerieTooltip word="bivariate scoring">
              <HelpCircle className="h-3.5 w-3.5 text-cyan-400" />
            </ValerieTooltip>
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            How certain are you, or how heavily does this issue weigh?
          </p>
        </div>

        {/* Numeric Percentage Readout Badge */}
        <div className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/70 px-3 py-1 font-mono text-sm font-bold text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.2)]">
          <span>{confidenceScore}%</span>
          <span className="font-sans text-[10px] text-cyan-400/70">
            Certainty
          </span>
        </div>
      </div>

      {/* Gauge Description Pill */}
      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/80 px-3.5 py-2 text-xs">
        <span className={cn("font-semibold", confidenceTier.color)}>
          {confidenceTier.label}
        </span>
        <span className="text-[11px] text-slate-400">
          {confidenceTier.tone}
        </span>
      </div>

      {/* Custom Glowing Slider Track */}
      <div className="space-y-2">
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={confidenceScore}
            onChange={(e) => onChange(parseInt(e.target.value, 10))}
            className="h-2.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400 focus:outline-none"
            aria-label="Confidence gauge slider"
          />
        </div>

        <div className="flex justify-between font-mono text-[11px] text-slate-400">
          <span>0% (Guess / Intuition)</span>
          <span>50%</span>
          <span>100% (Absolute Conviction)</span>
        </div>
      </div>
    </div>
  )
}
