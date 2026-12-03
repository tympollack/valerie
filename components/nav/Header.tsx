"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, Menu } from "lucide-react"
import { BottomSheet } from "@/components/canopy/primitives"
import { UserNav } from "@/components/valerie/UserNav"
import { VotaryEmblem } from "@/components/brand/VotaryEmblem"
import { siteConfig } from "@/config/site"
import type { UserContext } from "@/app/actions/auth"
import { cn } from "@/lib/utils"

export interface HeaderProps {
  userContext?: UserContext
  showBackButton?: boolean
  backButtonHref?: string
  backButtonLabel?: string
  activeNav?: string
  className?: string
}

export function Header({
  userContext,
  showBackButton = false,
  backButtonHref = "/",
  backButtonLabel = "Back to Deliberation",
  activeNav = "Deliberation",
  className,
}: HeaderProps) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b border-cyan-500/20 bg-slate-950/85 backdrop-blur-xl transition-colors",
        className
      )}
    >
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-3 sm:px-6">
        {/* Left Side: Brand, Optional Back Button, Title, and Telemetry Pill */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => setIsMobileNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={isMobileNavOpen}
            data-testid="valerie-mobile-nav-toggle"
            className="inline-flex h-10 min-h-[40px] w-10 min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/60 text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-300 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none md:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          {showBackButton && (
            <Link
              href={backButtonHref}
              className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 text-xs font-semibold text-slate-400 transition-colors hover:border-cyan-500/30 hover:text-cyan-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{backButtonLabel}</span>
              <span className="sm:hidden">Back</span>
            </Link>
          )}

          {showBackButton && (
            <div className="hidden h-4 w-px bg-slate-800 sm:block" />
          )}

          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 transition-opacity hover:opacity-90 sm:gap-3"
            aria-label={`${siteConfig.name} Home`}
          >
            <VotaryEmblem size={34} className="shrink-0" />
            <div className="flex min-w-0 flex-col leading-tight">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "truncate text-base font-bold tracking-tight text-slate-100 transition-colors group-hover:text-cyan-300",
                    showBackButton ? "hidden sm:inline" : "inline"
                  )}
                >
                  {siteConfig.name}
                </span>
                <span className="hidden truncate text-xs font-medium text-slate-400 sm:inline">
                  · Civic Deliberation
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded border border-cyan-500/30 bg-cyan-950/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-cyan-400 uppercase",
                    showBackButton
                      ? "hidden md:inline"
                      : "hidden min-[480px]:inline"
                  )}
                >
                  {siteConfig.telemetry.system}
                </span>
              </div>
              <span className="hidden truncate font-mono text-[11px] tracking-tight text-cyan-500/80 md:block">
                {siteConfig.tagline}
              </span>
            </div>
          </Link>

          {/* Navigation Chips */}
          <nav
            aria-label="Primary Navigation"
            className="ml-2 hidden items-center gap-1.5 border-l border-slate-800/80 pl-4 md:flex"
          >
            {siteConfig.navItems.map((item) => {
              const isActive = activeNav === item.title
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors",
                    isActive
                      ? "border border-cyan-500/40 bg-cyan-950/70 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.2)]"
                      : "text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  )}
                >
                  {item.title}
                </Link>
              )
            })}
          </nav>
        </div>

        {/* Right Side: User Profile / Navigation (Decluttered visual navbar) */}
        <div className="flex shrink-0 items-center gap-2 text-xs sm:gap-3">
          {/* Assistive metadata preserved while visual utility pills are relocated to Settings */}
          <span className="sr-only" style={{ height: 16 }}>
            <span>{siteConfig.telemetry.kernel}</span>
            <span>Anti-Bandwagoning</span>
            <span>SHA-256 AI Active</span>
          </span>

          <UserNav initialUserContext={userContext} />
        </div>
      </div>

      {isMobileNavOpen && (
        <BottomSheet
          isOpen={isMobileNavOpen}
          onClose={() => setIsMobileNavOpen(false)}
          title="Navigation"
          subtitle="The Votary civic protocol"
          size="sm"
          testID="valerie-mobile-nav"
          className="border-cyan-500/25 bg-slate-950/95 text-slate-100"
          headerClassName="border-slate-800/80 bg-slate-950/80"
          bodyClassName="px-5 py-4"
        >
          <nav aria-label="Mobile Navigation" className="space-y-2">
            {siteConfig.navItems.map((item) => {
              const isActive = activeNav === item.title
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileNavOpen(false)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-[44px] items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition-colors",
                    isActive
                      ? "border-cyan-500/50 bg-cyan-950/60 text-cyan-200"
                      : "border-slate-800 bg-slate-900/50 text-slate-300 hover:border-cyan-500/30 hover:text-cyan-200"
                  )}
                >
                  <span>{item.title}</span>
                  {item.badge && (
                    <span className="text-xs text-slate-500">{item.badge}</span>
                  )}
                </Link>
              )
            })}
          </nav>
        </BottomSheet>
      )}
    </header>
  )
}
