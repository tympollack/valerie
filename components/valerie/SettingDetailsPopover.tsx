"use client"

import { Popover } from "@/components/canopy/primitives"
import { SystemSettingItem } from "@/app/actions/valerieSettingsActions"

export function SettingDetailsPopover({
  setting,
}: {
  setting: SystemSettingItem
}) {
  return (
    <Popover
      placement="top"
      offset={8}
      className="w-72 border-slate-700 bg-slate-950/95 p-3 text-slate-100 shadow-[0_0_25px_rgba(6,182,212,0.18)]"
      trigger={
        <button
          type="button"
          aria-label={`View full details for ${setting.key}`}
          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 px-2 text-[10px] font-semibold text-cyan-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-200 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none"
        >
          Details
        </button>
      }
    >
      <div className="space-y-2 whitespace-normal">
        <p className="font-mono text-xs font-semibold break-all text-cyan-300">
          {setting.key}
        </p>
        <p className="text-xs leading-relaxed whitespace-normal text-slate-300">
          {setting.description || "No description provided."}
        </p>
      </div>
    </Popover>
  )
}
