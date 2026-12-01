import { getCurrentUserContext } from "@/app/actions/auth"
import { getSystemSettings } from "@/app/actions/valerieSettingsActions"
import { AdminSettingsView } from "@/components/valerie/AdminSettingsView"
import { Header } from "@/components/nav/Header"
import { Sliders } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function AdminSettingsPage() {
  const [userContext, settingsResult] = await Promise.all([
    getCurrentUserContext().catch(() => null),
    getSystemSettings().catch(() => ({ success: false, data: [] })),
  ])

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      {/* Background ambient lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-0 left-1/2 h-[350px] w-[700px] -translate-x-1/2 bg-gradient-to-b from-cyan-500/10 via-cyan-950/20 to-transparent opacity-70 blur-3xl" />
        <div className="absolute right-1/4 bottom-0 h-[300px] w-[400px] bg-teal-500/5 blur-3xl" />
      </div>

      {/* Top Navbar */}
      <Header
        userContext={userContext ?? undefined}
        showBackButton
        backButtonHref="/"
        backButtonLabel="Back to Polls"
        activeNav="Settings"
      />

      {/* Main Content */}
      <main className="relative flex flex-1 flex-col items-center justify-start px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl space-y-8">
          {/* Header */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-wider text-cyan-400 uppercase">
              <Sliders className="h-3.5 w-3.5" />
              <span>Runtime Tuning &amp; Governor Controls</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              System Settings &amp; Dynamic Parameters
            </h1>
            <p className="max-w-2xl text-xs text-slate-400 sm:text-sm">
              Tuning panel for commit-and-reveal lock cooldowns, advocate
              20-hour labor caps, Sovereign Citizen Decree compilation
              thresholds, and 60/30/10 AI bias Discovery.
            </p>
          </div>

          {/* Interactive Settings View */}
          <AdminSettingsView
            initialSettings={settingsResult.data}
            userContext={userContext}
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/90 px-4 py-6 text-center text-xs text-slate-400">
        <p className="mx-auto max-w-2xl">
          Project Valerie • Dynamic Governance &amp; Operational Threshold
          Controls.
        </p>
      </footer>
    </div>
  )
}
