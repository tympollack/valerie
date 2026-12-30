"use client"

import { useState, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  Activity,
  User,
  Key,
  LogOut,
  LogIn,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Loader2,
  Globe,
  Fingerprint,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { type UserContext, signOutAction } from "@/app/actions/auth"
import { clearBrowserSupabaseCookies } from "@/lib/auth/callback"
import { createClient } from "@/lib/supabase/client"
import { siteConfig } from "@/config/site"
import { cn } from "@/lib/utils"

interface SettingsViewProps {
  userContext: UserContext
}

export function SettingsView({ userContext }: SettingsViewProps) {
  const router = useRouter()
  const [copiedId, setCopiedId] = useState(false)
  const [isSigningOut, startSignOut] = useTransition()

  const handleCopyId = () => {
    if (userContext.userId) {
      navigator.clipboard.writeText(userContext.userId)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 2000)
    }
  }

  const handleSignOut = () => {
    startSignOut(async () => {
      try {
        const supabase = createClient()
        await supabase.auth.signOut()
      } catch {
        // Non-blocking
      }
      if (typeof window !== "undefined") {
        clearBrowserSupabaseCookies(window.location.hostname)
      }
      await signOutAction()
      router.refresh()
    })
  }

  const [returnToUrl, setReturnToUrl] = useState("")

  useEffect(() => {
    if (typeof window !== "undefined") {
      const hasAuthHash =
        window.location.hash.includes("access_token=") ||
        window.location.hash.includes("refresh_token=") ||
        window.location.hash.includes("token_type=")
      const safeHash = hasAuthHash ? "" : window.location.hash
      setReturnToUrl(window.location.pathname + window.location.search + safeHash)

      if (hasAuthHash) {
        const cleanUrl = window.location.pathname + window.location.search
        try {
          window.history.replaceState(null, "", cleanUrl)
        } catch {
          window.location.hash = ""
        }
      }
    }
  }, [])

  const hubBaseUrl =
    typeof window !== "undefined" &&
    window.location.hostname.endsWith(".sunshade.icu")
      ? "https://hub.sunshade.icu"
      : "https://hub.sunshade.icu"

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback?return_to=${encodeURIComponent(returnToUrl || "/settings")}`
      : "/auth/callback"

  const currentUrl = (() => {
    if (typeof window === "undefined") return returnToUrl || "/settings"
    try {
      const parsed = new URL(window.location.href)
      if (
        parsed.hash.includes("access_token=") ||
        parsed.hash.includes("refresh_token=") ||
        parsed.hash.includes("token_type=")
      ) {
        parsed.hash = ""
      }
      return parsed.toString()
    } catch {
      return returnToUrl || "/settings"
    }
  })()

  const loginUrl = `${hubBaseUrl}/login?redirect=${encodeURIComponent(callbackUrl)}`
  const verifyUrl = `${hubBaseUrl}/login?redirect=${encodeURIComponent(callbackUrl)}&verify=true&redirectTo=${encodeURIComponent(currentUrl)}`

  return (
    <div className="space-y-6">
      {/* ── 1. Authentication Status Card ─────────────────────────────── */}
      <div className="space-y-5 rounded-2xl border border-cyan-500/30 bg-slate-950/80 p-6 shadow-[0_0_30px_rgba(6,182,212,0.1)] backdrop-blur-xl">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-teal-600 font-black text-slate-950 shadow-md">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <span>Citizen Identity &amp; Auth</span>
                <Badge
                  variant="outline"
                  className={cn(
                    "px-2 py-0.5 font-mono text-[10px]",
                    userContext.authenticated
                      ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                      : "border-slate-700 bg-slate-900 text-slate-400"
                  )}
                >
                  {userContext.authenticated
                    ? "SSO Connected"
                    : "Unauthenticated"}
                </Badge>
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Unified cross-domain authentication across the SunShade
                ecosystem.
              </p>
            </div>
          </div>

          {userContext.authenticated ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="shrink-0 gap-1.5 border-rose-500/30 bg-rose-950/30 text-xs text-rose-300 hover:bg-rose-900/40 hover:text-rose-200"
            >
              {isSigningOut ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Signing Out...</span>
                </>
              ) : (
                <>
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log Out of Valerie</span>
                </>
              )}
            </Button>
          ) : (
            <a
              href={loginUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/60 px-4 py-2 text-xs font-semibold text-cyan-300 shadow-sm transition-colors hover:bg-cyan-900/60"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Log In via SunShade Hub</span>
            </a>
          )}
        </div>

        {/* Identity Details Grid */}
        {userContext.authenticated ? (
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <span className="block text-[11px] text-slate-400">
                Email / Username
              </span>
              <p className="font-mono font-medium text-slate-100">
                {userContext.email ||
                  userContext.displayName ||
                  "Anonymous Citizen"}
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="block text-[11px] text-slate-400">
                  Unified User ID (sub)
                </span>
                {userContext.userId && (
                  <button
                    onClick={handleCopyId}
                    className="flex cursor-pointer items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300"
                    title="Copy User ID"
                  >
                    {copiedId ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <p className="truncate font-mono text-cyan-300">
                {userContext.userId || "Not set"}
              </p>
            </div>
          </div>
        ) : (
          <Alert className="border-slate-800 bg-slate-900/50 text-slate-300">
            <Key className="h-4 w-4 text-cyan-400" />
            <AlertDescription className="text-xs">
              You are currently viewing Valerie as an unauthenticated guest. You
              can explore polls and inspect AI definitions, but signing in via
              the SunShade Hub is required to commit bivariate votes.
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* ── 2. One Person, One Voice (Citizen Verification) Card ─────── */}
      <div className="space-y-5 rounded-2xl border border-cyan-500/30 bg-slate-950/80 p-6 shadow-[0_0_30px_rgba(6,182,212,0.1)] backdrop-blur-xl">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-xl font-black shadow-md border",
              userContext.isHumanVerified
                ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.15)]"
                : "border-slate-800 bg-slate-900/80 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.1)]"
            )}
          >
            {userContext.isHumanVerified ? (
              <ShieldCheck className="h-6 w-6" />
            ) : (
              <ShieldCheck className="h-6 w-6 text-slate-300" />
            )}
          </div>
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <span>One Person, One Voice (Citizen Verification)</span>
              <Badge
                variant="outline"
                className={cn(
                  "px-2 py-0.5 font-mono text-[10px]",
                  userContext.isHumanVerified
                    ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                    : "border-slate-700 bg-slate-900/60 text-slate-300"
                )}
              >
                {userContext.isHumanVerified
                  ? "VERIFIED HUMAN"
                  : "VERIFICATION REQUIRED"}
              </Badge>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Protects civic deliberation from duplicate voting, bot farms, and
              brigading.
            </p>
          </div>
        </div>

        {/* Verification Status Details */}
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <span className="block text-[11px] text-slate-400">
              Voting Eligibility
            </span>
            <div className="flex items-center gap-1.5 font-semibold">
              {userContext.isHumanVerified ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span className="text-emerald-300">
                    Eligible (1 Human, 1 Vote)
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-slate-400" />
                  <span className="text-slate-300">
                    Locked (Requires Proof)
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <span className="block text-[11px] text-slate-400">
              Verification Status
            </span>
            <span
              className={cn(
                "font-semibold",
                userContext.isHumanVerified
                  ? "text-emerald-300"
                  : "text-amber-300"
              )}
            >
              {userContext.isHumanVerified
                ? "Verified Citizen"
                : "Action Needed"}
            </span>
            <span className="hidden font-mono text-[10px] text-slate-400 uppercase sm:block">
              {userContext.isHumanVerified ? "Confirmed on Hub" : "Setup Needed"}
            </span>
          </div>

          <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <span className="block text-[11px] text-slate-400">
              Civic Standing
            </span>
            <span
              className={cn(
                "font-semibold",
                userContext.trustState === "active"
                  ? "text-emerald-300"
                  : "text-rose-400"
              )}
            >
              {userContext.trustState === "active"
                ? "Good Standing"
                : "Review Required"}
            </span>
            <span className="hidden font-mono text-[10px] text-slate-400 uppercase sm:block">
              Status: {userContext.trustState}
            </span>
          </div>
        </div>

        {/* Explainer Box */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs leading-relaxed text-slate-300">
          <p className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Fingerprint className="h-4 w-4 text-cyan-400" />
            <span>Why Citizen Verification is Enforced</span>
          </p>
          <p className="text-slate-400">
            Your vote is placed into a 24-hour sealed lockbox so early numbers cannot influence the community. To ensure fair outcomes and prevent bot manipulation, votes are kept private until tallies open and are only accepted from verified citizens in good standing issued by the SunShade Hub.
          </p>
        </div>

        {/* Action Button if unverified */}
        {!userContext.isHumanVerified && (
          <div className="pt-2">
            <a
              href={verifyUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-4 py-3 text-xs font-semibold text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.15)] transition-all duration-150 hover:bg-cyan-900/50 hover:text-cyan-200"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Complete Citizen Verification on SunShade Hub</span>
              <ExternalLink className="ml-1 h-4 w-4" />
            </a>
          </div>
        )}
      </div>

      {/* ── 3. SunShade Ecosystem Integration Links ────────────────────── */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-6">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Globe className="h-4 w-4 text-cyan-400" />
          <span>Connected SunShade Services</span>
        </h3>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <a
            href={`${hubBaseUrl}/dashboard`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <div>
              <p className="font-semibold text-slate-100">
                SunShade Hub Dashboard
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Manage token balances, badges, and unlocks
              </p>
            </div>
            <ExternalLink className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
          </a>

          <a
            href={verifyUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <div>
              <p className="font-semibold text-slate-100">
                Identity Verification Portal
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Confirm your identity and voter eligibility
              </p>
            </div>
            <ExternalLink className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
          </a>

          <a
            href={`${hubBaseUrl}/dashboard#profile`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <div>
              <p className="font-semibold text-slate-100">
                Citizen Profile &amp; Settings
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Update avatar, password, and security
              </p>
            </div>
            <ExternalLink className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
          </a>
        </div>
      </div>

      {/* ── 4. System Diagnostics & Telemetry ─────────────────────────────── */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-6">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Activity className="h-4 w-4 text-cyan-400" />
          <span>System Diagnostics &amp; Deliberation Telemetry</span>
        </h3>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 font-mono text-xs font-bold text-cyan-400">
              V
            </div>
            <div>
              <p className="font-semibold text-slate-100">Telemetry Kernel</p>
              <p className="font-mono text-[11px] text-slate-400">
                {siteConfig.telemetry.kernel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-950/60 text-cyan-400">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-100">Anti-Bandwagoning</p>
              <p className="text-[11px] text-slate-400">
                Consensus protection active
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-950/60 text-emerald-400">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-100">SHA-256 AI Attestation</p>
              <p className="text-[11px] text-slate-400">
                Cryptographic attestation online
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
