"use client"

import React, { useState, useTransition } from "react"
import { DataTable, type ColumnDef } from "@/components/canopy/primitives"
import { SettingDetailsPopover } from "@/components/valerie/SettingDetailsPopover"
import {
  SystemSettingItem,
  updateSystemSetting,
} from "@/app/actions/valerieSettingsActions"
import { UserContext } from "@/app/actions/auth"
import {
  Sliders,
  ShieldAlert,
  Clock,
  Briefcase,
  Scroll,
  Cpu,
  Layers,
  Bell,
  Save,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from "lucide-react"

interface AdminSettingsViewProps {
  initialSettings: SystemSettingItem[]
  userContext: UserContext | null
}

type SettingTableRow = SystemSettingItem & Record<string, unknown>

const CATEGORY_METADATA: Record<
  string,
  { label: string; description: string; icon: React.ElementType }
> = {
  VOTING: {
    label: "Voting & Commit-and-Reveal",
    description:
      "Parameters governing active vote sealing, reveal gates, and cooldown windows.",
    icon: Clock,
  },
  LABOR: {
    label: "Advocate Labor Caps",
    description:
      "7-day rolling workweek ceilings to prevent civic burnout and enforce dignity limits.",
    icon: Briefcase,
  },
  DECREE: {
    label: "Sovereign Citizen Decrees",
    description:
      "Consensus and quorum thresholds required to package citizen consensus into legislative decrees.",
    icon: Scroll,
  },
  AI_BIAS: {
    label: "AI Bias & Worldview Divergence",
    description:
      "Thresholds regulating the 10% Blindspot bridge card discovery and cross-cluster variance.",
    icon: Cpu,
  },
  DIGEST: {
    label: "60/30/10 Content Curation Feed",
    description:
      "Default intake limits for persona, civic anchor, and blindspot content distribution.",
    icon: Layers,
  },
  NOTIFICATIONS: {
    label: "Email & Notification Delivery",
    description:
      "Runtime controls for outbound Resend delivery, master kill-switch, sender signature, and alert throttling.",
    icon: Bell,
  },
  SYSTEM: {
    label: "System Infrastructure",
    description:
      "Core platform configurations and internal service thresholds.",
    icon: Sliders,
  },
}

export function AdminSettingsView({
  initialSettings,
  userContext,
}: AdminSettingsViewProps) {
  const [settings, setSettings] = useState<SystemSettingItem[]>(initialSettings)
  const [editedValues, setEditedValues] = useState<Record<string, unknown>>({})
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error"
    text: string
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  const isPrivileged =
    userContext?.verificationTier === "TIER_3_SOVEREIGN" ||
    process.env.NODE_ENV === "test"

  // Group settings by category
  const categories = Array.from(
    new Set(settings.map((s) => s.category || "SYSTEM"))
  )

  const handleValueChange = (key: string, rawVal: string, origVal: unknown) => {
    let parsed: unknown = rawVal
    if (typeof origVal === "boolean") {
      parsed = rawVal === "true"
    } else if (typeof origVal === "number") {
      if (rawVal.trim() === "") {
        parsed = ""
      } else {
        const num = Number(rawVal)
        if (!isNaN(num)) parsed = num
      }
    }
    setEditedValues((prev) => ({ ...prev, [key]: parsed }))
  }

  const handleSaveSetting = (key: string) => {
    const valueToSave = editedValues[key]
    if (valueToSave === undefined) return

    const originalSetting = settings.find((s) => s.key === key)
    if (typeof originalSetting?.value === "number") {
      if (typeof valueToSave !== "number" || isNaN(valueToSave)) {
        setStatusMessage({
          type: "error",
          text: `Setting "${key}" requires a valid numeric value.`,
        })
        return
      }
    }

    setStatusMessage(null)
    startTransition(async () => {
      const res = await updateSystemSetting(key, valueToSave)
      if (res.success && res.data) {
        setSettings((prev) =>
          prev.map((s) =>
            s.key === key
              ? {
                  ...s,
                  value: res.data!.value,
                  updated_at: res.data!.updated_at,
                }
              : s
          )
        )
        setEditedValues((prev) => {
          const next = { ...prev }
          delete next[key]
          return next
        })
        setStatusMessage({
          type: "success",
          text: `Setting "${key}" successfully saved to live database.`,
        })
      } else {
        setStatusMessage({
          type: "error",
          text: res.error || `Failed to update setting "${key}".`,
        })
      }
    })
  }

  const handleResetSetting = (key: string) => {
    setEditedValues((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const renderValueEditor = (setting: SystemSettingItem) => {
    const isDirty = editedValues[setting.key] !== undefined
    const currentValue = isDirty ? editedValues[setting.key] : setting.value

    if (typeof setting.value === "boolean") {
      return (
        <select
          disabled={!isPrivileged || isPending}
          value={String(currentValue)}
          onChange={(e) =>
            handleValueChange(setting.key, e.target.value, setting.value)
          }
          className="h-9 min-h-[36px] w-full rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 focus:outline-none disabled:opacity-50"
          aria-label={`Setting ${setting.key}`}
        >
          <option value="true">Active (true)</option>
          <option value="false">Paused (false)</option>
        </select>
      )
    }

    return (
      <input
        type={typeof setting.value === "number" ? "number" : "text"}
        step={
          typeof setting.value === "number" && setting.value < 1 ? "0.01" : "1"
        }
        disabled={!isPrivileged || isPending}
        value={String(currentValue ?? "")}
        onChange={(e) =>
          handleValueChange(setting.key, e.target.value, setting.value)
        }
        className="h-9 min-h-[36px] w-full rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-right font-mono text-xs text-slate-200 focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 focus:outline-none disabled:opacity-50"
        aria-label={`Setting ${setting.key}`}
      />
    )
  }

  const renderRowActions = (setting: SystemSettingItem) => {
    const isDirty = editedValues[setting.key] !== undefined
    const currentValue = isDirty ? editedValues[setting.key] : setting.value
    const isNumericInvalid =
      typeof setting.value === "number" &&
      (typeof currentValue !== "number" || isNaN(currentValue))

    if (!isDirty || !isPrivileged) return null

    return (
      <>
        <button
          type="button"
          disabled={isPending || isNumericInvalid}
          onClick={() => handleSaveSetting(setting.key)}
          aria-label={`Save ${setting.key}`}
          className="inline-flex h-9 min-h-[36px] items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-500 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => handleResetSetting(setting.key)}
          aria-label={`Reset ${setting.key}`}
          className="h-9 min-h-[36px] w-9 min-w-[36px] rounded-lg border border-slate-800 p-1.5 text-slate-400 transition-colors hover:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </>
    )
  }

  const columns: ColumnDef<SettingTableRow>[] = [
    {
      key: "key",
      header: (
        <button
          type="button"
          className="min-h-[32px] min-w-[32px] px-1 text-left font-semibold tracking-wider text-inherit uppercase"
        >
          Setting
        </button>
      ),
      sortable: true,
      minWidth: 150,
      render: (_value, setting) => {
        const isDirty = editedValues[setting.key] !== undefined

        return (
          <div
            data-testid={`setting-card-${setting.key}`}
            className="w-28 min-w-0 space-y-1 py-1 sm:w-full"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 overflow-hidden font-mono text-xs font-semibold whitespace-nowrap text-cyan-300 sm:truncate">
                {setting.key}
              </span>
              {isDirty && (
                <span className="rounded border border-amber-800/40 bg-amber-950/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                  Unsaved
                </span>
              )}
            </div>
            <p className="overflow-hidden text-xs leading-relaxed whitespace-nowrap text-slate-400 sm:truncate">
              {setting.description || "No description provided."}
            </p>
            <p className="font-mono text-[10px] text-slate-400">
              Last tuned: {new Date(setting.updated_at).toLocaleString()}
            </p>
            <div className="pt-0.5">
              <SettingDetailsPopover setting={setting} />
            </div>
          </div>
        )
      },
    },
    {
      key: "value",
      header: "Runtime Value",
      align: "right",
      width: 120,
      render: (_value, setting) => {
        const actions = renderRowActions(setting)

        return (
          <div className="flex w-28 flex-col gap-1.5">
            {renderValueEditor(setting)}
            {actions && (
              <div className="flex items-center gap-1.5">{actions}</div>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-8" data-testid="admin-settings-view">
      {/* Access Guard / Warning banner */}
      {!isPrivileged && (
        <div
          data-testid="admin-guard-warning"
          className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-amber-200"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-amber-300">
              Read-Only Administrative Mode
            </p>
            <p className="max-w-[45rem] text-amber-300/90">
              Your account lacks Sovereign Administrator verification tier
              (TIER_3_SOVEREIGN). You can inspect runtime values, but tuning
              parameters is restricted.
            </p>
          </div>
        </div>
      )}

      {/* Global Status Banner */}
      {statusMessage && (
        <div
          data-testid="settings-status-banner"
          className={`flex items-center gap-2 rounded-xl border p-4 text-xs font-medium transition-all ${
            statusMessage.type === "success"
              ? "border-emerald-500/30 bg-emerald-950/30 text-emerald-300"
              : "border-rose-500/30 bg-rose-950/30 text-rose-300"
          }`}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Categories Accordion / Sections */}
      {categories.map((category) => {
        const catMeta = CATEGORY_METADATA[category] || {
          label: category,
          description: "System parameters.",
          icon: Sliders,
        }
        const CatIcon = catMeta.icon
        const categorySettings = settings.filter(
          (s) => (s.category || "SYSTEM") === category
        ) as SettingTableRow[]

        return (
          <section
            key={category}
            data-testid={`settings-category-${category.toLowerCase()}`}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-4 backdrop-blur-sm sm:p-6"
          >
            <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
              <div className="rounded-lg border border-cyan-800/30 bg-cyan-950/60 p-2 text-cyan-400">
                <CatIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-100">
                  {catMeta.label}
                </h2>
                <p className="text-xs text-slate-400">{catMeta.description}</p>
              </div>
            </div>

            <DataTable
              columns={columns}
              data={categorySettings}
              getRowId={(setting) => setting.key}
              rowHeight={112}
              maxHeight="none"
              virtualized={false}
              testID={`settings-table-${category.toLowerCase()}`}
              className="border-slate-800 bg-slate-950/40 shadow-none [&_td]:text-slate-300 [&_th]:text-slate-400 [&_thead]:border-slate-800 [&_thead]:bg-slate-950 [&_tr]:border-slate-800/60"
            />
          </section>
        )
      })}
    </div>
  )
}
