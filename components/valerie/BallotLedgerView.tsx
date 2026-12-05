"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lock,
  Unlock,
  ScrollText,
  LogIn,
  AlertCircle,
  Compass,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BallotLedgerCard } from "@/components/valerie/BallotLedgerCard";
import {
  getUserBallotLedgerAction,
  type BallotLedgerEntry,
  type BallotLedgerSummary,
} from "@/app/actions/valerieLedgerActions";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export type LedgerFilter = "ALL" | "SEALED" | "UNLOCKED";

export interface BallotLedgerViewProps {
  authenticated: boolean;
  initialEntries: BallotLedgerEntry[];
  initialSummary: BallotLedgerSummary;
  initialError?: string;
  appOrigin?: string;
}

export function BallotLedgerView({
  authenticated,
  initialEntries,
  initialSummary,
  initialError,
  appOrigin = siteConfig.url,
}: BallotLedgerViewProps) {
  const router = useRouter();
  const [entries, setEntries] = useState<BallotLedgerEntry[]>(initialEntries);
  const [summary, setSummary] = useState<BallotLedgerSummary>(initialSummary);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);
  const [filter, setFilter] = useState<LedgerFilter>("ALL");
  const [isMounted, setIsMounted] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [clientOrigin, setClientOrigin] = useState<string>(appOrigin);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshedLocksRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setEntries(initialEntries);
    setSummary(initialSummary);
    setErrorMsg(initialError ?? null);
  }, [initialEntries, initialSummary, initialError]);

  useEffect(() => {
    setIsMounted(true);
    setNowMs(Date.now());
    if (typeof window !== "undefined" && window.location.origin) {
      setClientOrigin(window.location.origin);
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Refresh ledger from server once when a sealed lockbox countdown crosses 00:00:00
  useEffect(() => {
    if (!authenticated || !isMounted) return;
    const newlyExpired = entries.filter((entry) => {
      if (entry.isUnlocked || refreshedLocksRef.current.has(entry.pollId)) {
        return false;
      }
      const lockMs = new Date(entry.lockedUntil).getTime();
      return Number.isFinite(lockMs) && nowMs > lockMs;
    });

    if (newlyExpired.length === 0) return;
    for (const item of newlyExpired) {
      refreshedLocksRef.current.add(item.pollId);
    }

    let cancelled = false;
    void (async () => {
      const fresh = await getUserBallotLedgerAction();
      if (!cancelled && fresh.success) {
        setEntries(fresh.entries);
        setSummary(fresh.summary);
        setErrorMsg(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authenticated, isMounted, nowMs, entries]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const fresh = await getUserBallotLedgerAction();
      if (fresh.success) {
        setEntries(fresh.entries);
        setSummary(fresh.summary);
        setErrorMsg(null);
      } else if (fresh.error) {
        setErrorMsg(fresh.error);
      }
      router.refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const filteredEntries = useMemo(() => {
    if (filter === "SEALED") {
      return entries.filter((e) => !e.isUnlocked);
    }
    if (filter === "UNLOCKED") {
      return entries.filter((e) => e.isUnlocked);
    }
    return entries;
  }, [entries, filter]);

  const loginUrl = useMemo(() => {
    const origin = (clientOrigin || siteConfig.url).replace(/\/+$/, "");
    const callback = `${origin}/auth/callback?return_to=${encodeURIComponent("/my-ballots")}`;
    return `https://hub.sunshade.icu/login?redirect=${encodeURIComponent(callback)}`;
  }, [clientOrigin]);

  // 1. Unauthenticated State
  if (!authenticated) {
    return (
      <div
        data-testid="ballot-ledger-unauthenticated"
        className="space-y-5 rounded-2xl border border-cyan-500/30 bg-slate-950/85 p-8 text-center shadow-[0_0_30px_rgba(6,182,212,0.1)] backdrop-blur-xl"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/40 bg-cyan-950/60 text-cyan-300">
          <Lock className="h-7 w-7" />
        </div>
        <div className="mx-auto max-w-md space-y-2">
          <h2 className="text-lg font-bold text-slate-100">
            Sign In to View Your Ballot Ledger
          </h2>
          <p className="text-xs leading-relaxed text-slate-300">
            Your committed ballots, 24-hour lockbox countdowns, and unlocked
            community consensus receipts are tied to your SunShade Citizen
            session.
          </p>
        </div>
        <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
          <a
            href={loginUrl}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg transition-opacity hover:opacity-95"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In with SunShade Hub</span>
          </a>
          <Link href="/">
            <Button
              variant="outline"
              className="min-h-[44px] cursor-pointer rounded-xl border-slate-700 bg-slate-900/70 px-4 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200"
            >
              <Compass className="mr-1.5 h-3.5 w-3.5 text-cyan-400" />
              <span>Active Deliberation</span>
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Error Alert */}
      {errorMsg && (
        <Alert
          variant="destructive"
          className="border-rose-500/40 bg-rose-950/50 text-rose-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
            <AlertDescription className="text-xs leading-relaxed">
              {errorMsg}
            </AlertDescription>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="min-h-[40px] cursor-pointer border-rose-400/40 bg-rose-900/40 text-xs font-semibold text-rose-100 hover:bg-rose-900/70"
            >
              <RefreshCw
                className={cn("mr-1.5 h-3.5 w-3.5", isRefreshing && "animate-spin")}
              />
              <span>Retry</span>
            </Button>
          </div>
        </Alert>
      )}

      {/* Summary Telemetry Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-950/85 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 uppercase">
            <ScrollText className="h-3.5 w-3.5 text-slate-300" />
            <span>Committed Ballots</span>
          </div>
          <div
            data-testid="ledger-total-count"
            className="mt-1.5 font-mono text-2xl font-bold text-slate-100"
          >
            {summary.totalCount}
          </div>
        </div>

        <div className="rounded-2xl border border-cyan-500/30 bg-slate-950/85 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-2 text-[11px] font-mono text-cyan-300 uppercase">
            <Lock className="h-3.5 w-3.5 text-cyan-400" />
            <span>Sealed in Lockbox</span>
          </div>
          <div
            data-testid="ledger-sealed-count"
            className="mt-1.5 font-mono text-2xl font-bold text-cyan-300"
          >
            {summary.sealedCount}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/85 p-4 backdrop-blur-xl">
          <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-300 uppercase">
            <Unlock className="h-3.5 w-3.5 text-emerald-400" />
            <span>Unlocked Receipts</span>
          </div>
          <div
            data-testid="ledger-unlocked-count"
            className="mt-1.5 font-mono text-2xl font-bold text-emerald-300"
          >
            {summary.unlockedCount}
          </div>
        </div>
      </div>

      {/* Empty State OR Filter Tabs + Ledger List */}
      {entries.length === 0 ? (
        <div
          data-testid="ballot-ledger-empty"
          className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/85 p-8 text-center backdrop-blur-xl"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-950/50 text-cyan-400">
            <ScrollText className="h-6 w-6" />
          </div>
          <div className="mx-auto max-w-md space-y-1.5">
            <h2 className="text-base font-bold text-slate-100">
              No Committed Ballots Yet
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Cast a bivariate vote or premise challenge in the deliberation
              feed. Each submission enters a 24-hour sealed lockbox before
              unlocking full community consensus receipts.
            </p>
          </div>
          <div className="pt-1">
            <Link href="/">
              <Button className="min-h-[44px] cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 text-xs font-bold text-slate-950 hover:opacity-95">
                <Compass className="mr-1.5 h-4 w-4" />
                <span>Go to Deliberation Feed</span>
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter Pills & Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter ballots by lockbox status"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { id: "ALL", label: `All (${summary.totalCount})` },
                  { id: "SEALED", label: `Sealed Lockbox (${summary.sealedCount})` },
                  { id: "UNLOCKED", label: `Unlocked Receipts (${summary.unlockedCount})` },
                ] as const
              ).map((tab) => {
                const isSelected = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setFilter(tab.id)}
                    className={cn(
                      "min-h-[44px] cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                      isSelected
                        ? "border-cyan-500/50 bg-cyan-950/60 text-cyan-200 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
                        : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:text-slate-100"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="min-h-[44px] cursor-pointer rounded-xl border-slate-800 bg-slate-900/60 px-3.5 text-xs font-semibold text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
            >
              <RefreshCw
                className={cn("mr-1.5 h-3.5 w-3.5", isRefreshing && "animate-spin")}
              />
              <span>Refresh Status</span>
            </Button>
          </div>

          {/* Filtered Results */}
          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-6 text-center text-xs text-slate-300">
              No ballots match this filter.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => (
                <BallotLedgerCard
                  key={entry.pollId}
                  entry={entry}
                  nowMs={nowMs}
                  isMounted={isMounted}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
