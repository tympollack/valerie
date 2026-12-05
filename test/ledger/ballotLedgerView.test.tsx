import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BallotLedgerView } from "@/components/valerie/BallotLedgerView";
import { Header } from "@/components/nav/Header";
import type { BallotLedgerEntry } from "@/app/actions/valerieLedgerActions";

const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const mockGetUserBallotLedgerAction = vi.fn();
vi.mock("@/app/actions/valerieLedgerActions", () => ({
  getUserBallotLedgerAction: (...args: any[]) => mockGetUserBallotLedgerAction(...args),
}));

vi.mock("@/components/valerie/UserNav", () => ({
  UserNav: () => <div data-testid="mock-user-nav" />,
}));

describe("BallotLedgerView & /my-ballots Navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders My Ballots tab in Header navigation pointing to /my-ballots", () => {
    render(<Header activeNav="My Ballots" />);

    const navLink = screen.getByRole("link", { name: "My Ballots" });
    expect(navLink).toBeInTheDocument();
    expect(navLink).toHaveAttribute("href", "/my-ballots");
    expect(navLink).toHaveAttribute("aria-current", "page");
  });

  it("renders sign-in gate with absolute callback origin for unauthenticated visitors", () => {
    render(
      <BallotLedgerView
        authenticated={false}
        initialEntries={[]}
        initialSummary={{ totalCount: 0, sealedCount: 0, unlockedCount: 0, nextUnlockAt: null }}
        appOrigin="https://valerie-stag.sunshade.icu"
      />
    );

    expect(screen.getByTestId("ballot-ledger-unauthenticated")).toBeInTheDocument();
    expect(screen.getByText(/Sign In to View Your Ballot Ledger/i)).toBeInTheDocument();
    const signInLink = screen.getByRole("link", { name: /Sign In with SunShade Hub/i });
    expect(signInLink).toBeInTheDocument();
    const href = signInLink.getAttribute("href") || "";
    const parsed = new URL(href);
    const redirectParam = parsed.searchParams.get("redirect") || "";
    expect(redirectParam).toMatch(/^https?:\/\/.+\/auth\/callback\?return_to=%2Fmy-ballots$/);
  });

  it("renders empty state when authenticated citizen has no committed ballots", () => {
    render(
      <BallotLedgerView
        authenticated={true}
        initialEntries={[]}
        initialSummary={{ totalCount: 0, sealedCount: 0, unlockedCount: 0, nextUnlockAt: null }}
      />
    );

    expect(screen.getByTestId("ballot-ledger-empty")).toBeInTheDocument();
    expect(screen.getByText(/No Committed Ballots Yet/i)).toBeInTheDocument();
    expect(screen.getByTestId("ledger-total-count")).toHaveTextContent("0");
  });

  it("renders sealed lockbox countdowns and unlocked community receipts with status filters", () => {
    const futureLock = new Date(Date.now() + 5 * 3600 * 1000 + 120 * 1000).toISOString();
    const pastLock = new Date(Date.now() - 3600 * 1000).toISOString();

    const entries: BallotLedgerEntry[] = [
      {
        pollId: "poll-sealed-1",
        questionText: "Should city buses run 24/7 on arterial corridors?",
        axisCategory: "Transit Policy",
        materialDomain: "CIVIC_INFRASTRUCTURE",
        scopeTier: "LOCAL",
        targetLocaleCode: "US-OH",
        pollIsActive: true,
        pollCreatedAt: new Date().toISOString(),
        participationType: "VOTE",
        likertScore: 2,
        confidenceScore: 90,
        comment: "Essential for night-shift workers.",
        flagReason: null,
        suggestedAxisComment: null,
        votedAt: new Date().toISOString(),
        lockedUntil: futureLock,
        isUnlocked: false,
        decreeId: null,
        decreeTitle: null,
        decreeStatus: null,
        totalPollVotes: null,
        totalPollFlags: null,
        communityMeanLikert: null,
        communityMeanConfidence: null,
        communityWeightedSalience: null,
        bivariateDistribution: null,
      },
      {
        pollId: "poll-unlocked-2",
        questionText: "Should municipal parking lots install solar canopies?",
        axisCategory: "Clean Energy",
        materialDomain: "ENERGY",
        scopeTier: "STATE",
        targetLocaleCode: "US-OH",
        pollIsActive: true,
        pollCreatedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
        participationType: "VOTE",
        likertScore: 1,
        confidenceScore: 75,
        comment: null,
        flagReason: null,
        suggestedAxisComment: null,
        votedAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString(),
        lockedUntil: pastLock,
        isUnlocked: true,
        decreeId: "decree-abc",
        decreeTitle: "Solar Canopy Mandate",
        decreeStatus: "SEALED",
        totalPollVotes: 420,
        totalPollFlags: 3,
        communityMeanLikert: 1.35,
        communityMeanConfidence: 78.2,
        communityWeightedSalience: 1.41,
        bivariateDistribution: [
          { likertScore: -2, voteCount: 20, avgConfidence: 60, pctOfTotal: 4.8 },
          { likertScore: 1, voteCount: 200, avgConfidence: 76, pctOfTotal: 47.6 },
          { likertScore: 2, voteCount: 200, avgConfidence: 82, pctOfTotal: 47.6 },
        ],
      },
    ];

    render(
      <BallotLedgerView
        authenticated={true}
        initialEntries={entries}
        initialSummary={{
          totalCount: 2,
          sealedCount: 1,
          unlockedCount: 1,
          nextUnlockAt: futureLock,
        }}
      />
    );

    expect(screen.getByTestId("ledger-total-count")).toHaveTextContent("2");
    expect(screen.getByTestId("ledger-sealed-count")).toHaveTextContent("1");
    expect(screen.getByTestId("ledger-unlocked-count")).toHaveTextContent("1");

    // Sealed card shows countdown and hides community results
    expect(screen.getByTestId("locked-panel-poll-sealed-1")).toBeInTheDocument();
    expect(screen.getByTestId("lockbox-countdown-poll-sealed-1")).toHaveTextContent(/\d{2}:\d{2}:\d{2}/);
    expect(screen.getByText(/Essential for night-shift workers/i)).toBeInTheDocument();

    // Unlocked card shows real community metrics & decree link
    expect(screen.getByTestId("unlocked-panel-poll-unlocked-2")).toBeInTheDocument();
    expect(screen.getByText("420")).toBeInTheDocument();
    expect(screen.getByText("+1.41")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View Sovereign Decree/i })).toHaveAttribute(
      "href",
      "/decree/decree-abc"
    );

    // Filter to Sealed Lockbox only
    fireEvent.click(screen.getByRole("button", { name: /Sealed Lockbox \(1\)/i }));
    expect(screen.getByTestId("ledger-card-poll-sealed-1")).toBeInTheDocument();
    expect(screen.queryByTestId("ledger-card-poll-unlocked-2")).not.toBeInTheDocument();

    // Filter to Unlocked Receipts only
    fireEvent.click(screen.getByRole("button", { name: /Unlocked Receipts \(1\)/i }));
    expect(screen.queryByTestId("ledger-card-poll-sealed-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("ledger-card-poll-unlocked-2")).toBeInTheDocument();
  });

  it("renders both vote rationale and challenge note independently, and shows unavailable state when totals are null", () => {
    const pastLock = new Date(Date.now() - 3600 * 1000).toISOString();
    const entry: BallotLedgerEntry = {
      pollId: "poll-both-notes",
      questionText: "Should rural transit lines receive expanded weekend funding?",
      axisCategory: "Transit Equity",
      materialDomain: "CIVIC_INFRASTRUCTURE",
      scopeTier: "STATE",
      targetLocaleCode: "US-OH",
      pollIsActive: true,
      pollCreatedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
      participationType: "VOTE_AND_CHALLENGE",
      likertScore: 1,
      confidenceScore: 80,
      comment: "The revised service will reduce costs.",
      flagReason: "FALSE_DICHOTOMY",
      suggestedAxisComment: "Consider rural access",
      votedAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString(),
      lockedUntil: pastLock,
      isUnlocked: true,
      decreeId: null,
      decreeTitle: null,
      decreeStatus: null,
      totalPollVotes: null,
      totalPollFlags: null,
      communityMeanLikert: null,
      communityMeanConfidence: null,
      communityWeightedSalience: null,
      bivariateDistribution: null,
      resultsUnavailable: true,
    };

    render(
      <BallotLedgerView
        authenticated={true}
        initialEntries={[entry]}
        initialSummary={{ totalCount: 1, sealedCount: 0, unlockedCount: 1, nextUnlockAt: null }}
      />
    );

    expect(screen.getByText(/The revised service will reduce costs\./i)).toBeInTheDocument();
    expect(screen.getByText(/Consider rural access/i)).toBeInTheDocument();
    expect(screen.getByTestId("results-unavailable-poll-both-notes")).toBeInTheDocument();
    expect(screen.queryByText(/Validated Votes/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Explore Poll & Locale Results/i })).not.toBeInTheDocument();
  });
});
