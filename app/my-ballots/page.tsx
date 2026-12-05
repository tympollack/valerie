import { headers } from "next/headers";
import { getCurrentUserContext } from "@/app/actions/auth";
import { getUserBallotLedgerAction } from "@/app/actions/valerieLedgerActions";
import { Header } from "@/components/nav/Header";
import { BallotLedgerView } from "@/components/valerie/BallotLedgerView";
import { siteConfig } from "@/config/site";
import { ScrollText } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function MyBallotsPage() {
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

  const ledgerResult = userContext.authenticated
    ? await getUserBallotLedgerAction()
    : {
        success: true,
        authenticated: false,
        entries: [],
        summary: {
          totalCount: 0,
          sealedCount: 0,
          unlockedCount: 0,
          nextUnlockAt: null,
        },
        error: undefined,
      };

  let appOrigin = siteConfig.url;
  try {
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") || headerList.get("host");
    const proto = headerList.get("x-forwarded-proto") || "https";
    if (host) {
      appOrigin = `${proto}://${host}`;
    }
  } catch {
    // Fallback to configured siteConfig.url
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      {/* Background ambient cyan glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-0 left-1/2 h-[350px] w-[700px] -translate-x-1/2 bg-gradient-to-b from-cyan-500/10 via-cyan-950/20 to-transparent opacity-70 blur-3xl" />
        <div className="absolute right-1/4 bottom-0 h-[300px] w-[400px] bg-teal-500/5 blur-3xl" />
      </div>

      {/* Top Navbar */}
      <Header
        userContext={userContext}
        showBackButton
        backButtonHref="/"
        backButtonLabel="Back to Deliberation"
        activeNav="My Ballots"
      />

      {/* Main Content Area */}
      <main className="relative flex flex-1 flex-col items-center justify-start px-4 py-8 sm:py-12">
        <div className="w-full max-w-3xl space-y-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-wider text-cyan-400 uppercase">
              <ScrollText className="h-3.5 w-3.5" />
              <span>Commit-and-Reveal Citizen Ledger</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              My Ballots &amp; Lockbox Status
            </h1>
            <p className="text-xs text-slate-300 sm:text-sm">
              Track live 24-hour lockbox countdowns for sealed ballots and inspect
              unlocked community consensus receipts.
            </p>
          </div>

          <BallotLedgerView
            authenticated={userContext.authenticated}
            initialEntries={ledgerResult.entries}
            initialSummary={ledgerResult.summary}
            initialError={ledgerResult.success ? undefined : ledgerResult.error}
            appOrigin={appOrigin}
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/90 px-4 py-6 text-center text-xs text-slate-400">
        <p className="mx-auto max-w-2xl">
          The Votary • Citizen Ballot Ledger • Anti-Bandwagoning Sealed
          Commit-and-Reveal Protocol
        </p>
      </footer>
    </div>
  );
}
