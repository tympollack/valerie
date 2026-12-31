import Link from "next/link";
import { headers } from "next/headers";
import {
  User,
  ShieldCheck,
  ShieldAlert,
  LogIn,
  AlertCircle,
  Settings,
  ScrollText,
} from "lucide-react";
import { getCurrentUserContext } from "@/app/actions/auth";
import { getUserCivicProfileAction } from "@/app/actions/valerieProfileActions";
import { Header } from "@/components/nav/Header";
import { CivicCalibrationCard } from "@/components/valerie/CivicCalibrationCard";
import { CivicMilestonesGrid } from "@/components/valerie/CivicMilestonesGrid";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function resolveHubBaseUrl(host: string | null): string {
  if (host && host.includes("-stag.")) {
    return "https://hub-stag.sunshade.icu";
  }
  return "https://hub.sunshade.icu";
}

export default async function ProfilePage() {
  let userContext;
  try {
    userContext = await getCurrentUserContext();
  } catch {
    userContext = {
      authenticated: false,
      userId: null,
      email: null,
      displayName: null,
      isHumanVerified: false,
      verificationTier: "UNVERIFIED" as const,
      trustState: "active" as const,
    };
  }

  let host: string | null = null;
  let proto = "https";
  try {
    const headerList = await headers();
    host = headerList.get("x-forwarded-host") || headerList.get("host");
    proto = headerList.get("x-forwarded-proto") || "https";
  } catch {
    // Non-request context fallback
  }

  const hubBaseUrl = resolveHubBaseUrl(host);
  const callbackUrl = host
    ? `${proto}://${host}/auth/callback?return_to=${encodeURIComponent("/profile")}`
    : "/auth/callback?return_to=%2Fprofile";
  const loginUrl = `${hubBaseUrl}/login?redirect=${encodeURIComponent(callbackUrl)}`;

  const profileResult = userContext.authenticated
    ? await getUserCivicProfileAction()
    : null;

  const citizenLabel =
    userContext.displayName || userContext.email?.split("@")[0] || "Citizen";

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-0 left-1/2 h-[350px] w-[700px] -translate-x-1/2 bg-gradient-to-b from-cyan-500/10 via-cyan-950/20 to-transparent opacity-70 blur-3xl" />
        <div className="absolute right-1/4 bottom-0 h-[300px] w-[400px] bg-teal-500/5 blur-3xl" />
      </div>

      <Header
        userContext={userContext}
        showBackButton
        backButtonHref="/"
        backButtonLabel="Back to Deliberation"
        activeNav="Profile"
      />

      <main className="relative flex flex-1 flex-col items-center justify-start px-4 py-8 sm:py-12">
        <div className="w-full max-w-3xl space-y-6">
          {/* Page Header */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-wider text-cyan-400 uppercase">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Citizen Reflection</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
                {userContext.authenticated ? `${citizenLabel}` : "Your Civic Profile"}
              </h1>
              <p className="text-xs text-slate-300 sm:text-sm">
                A private, plain-spoken reflection of your voting certainty,
                topic participation, and quiet civic milestones.
              </p>
            </div>

            {userContext.authenticated && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={cn(
                    "gap-1.5 px-2.5 py-1 text-[11px] font-semibold",
                    userContext.isHumanVerified
                      ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                      : "border-amber-500/40 bg-amber-950/40 text-amber-300"
                  )}
                >
                  {userContext.isHumanVerified ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Verified Human</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Setup Needed</span>
                    </>
                  )}
                </Badge>

                <Link
                  href="/my-ballots"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-cyan-500/30 hover:text-cyan-200"
                >
                  <ScrollText className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <span>My Ballots</span>
                </Link>

                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-cyan-500/30 hover:text-cyan-200"
                >
                  <Settings className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Settings</span>
                </Link>
              </div>
            )}
          </div>

          {!userContext.authenticated ? (
            <section className="space-y-4 rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-6 text-center backdrop-blur-xl sm:p-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-950/50 text-cyan-300">
                <User className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-100">
                  Sign in to view your civic profile
                </h2>
                <p className="mx-auto max-w-md text-sm text-slate-300">
                  Your calibration history and earned milestones are private to
                  your SunShade Hub account.
                </p>
              </div>
              <div className="pt-1">
                <a
                  href={loginUrl}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/60 px-5 py-2.5 text-sm font-semibold text-cyan-200 transition-colors hover:bg-cyan-900/60"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Sign In with SunShade Hub</span>
                </a>
              </div>
            </section>
          ) : profileResult && !profileResult.success ? (
            <Alert className="border-rose-500/30 bg-rose-950/30 text-rose-200">
              <AlertCircle className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <AlertDescription className="text-xs">
                {profileResult.error ||
                  "We could not load your civic profile right now. Please try again in a moment."}
              </AlertDescription>
            </Alert>
          ) : profileResult?.profile ? (
            <div className="space-y-6">
              <CivicCalibrationCard profile={profileResult.profile} />
              <CivicMilestonesGrid
                milestones={profileResult.profile.milestones}
                hubUrl={hubBaseUrl}
              />
            </div>
          ) : null}
        </div>
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/90 px-4 py-6 text-center text-xs text-slate-400">
        <p className="mx-auto max-w-2xl">
          The Votary • Private Civic Reflection • One Person, One Voice
        </p>
      </footer>
    </div>
  );
}
