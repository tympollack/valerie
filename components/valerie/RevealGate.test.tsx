import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RevealGate } from "./RevealGate";
import * as localeActions from "@/app/actions/valerieLocaleActions";

describe("RevealGate Component", () => {
  it("renders blind voting commitment banner before submission without revealing community data", () => {
    render(<RevealGate isSubmitted={false} />);

    expect(screen.getByText(/Commit-and-Reveal Active/i)).toBeInTheDocument();
    expect(screen.getByText(/Blind Voting/i)).toBeInTheDocument();
    expect(screen.getByText(/Global vote tallies are sealed to eliminate/i)).toBeInTheDocument();

    // Ensure results and matrices are completely hidden before voting
    expect(screen.queryByText(/Aggregated Bivariate Distribution/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Marginal Sentiment Distribution/i)).not.toBeInTheDocument();
  });

  it("renders locked countdown timer after submission", () => {
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    render(
      <RevealGate
        isSubmitted={true}
        lockedUntil={futureDate}
        userVote={{ likertScore: 2, confidenceScore: 85 }}
      />
    );

    expect(screen.getByText(/Bivariate Vote Sealed/i)).toBeInTheDocument();
    expect(screen.getByText(/Strongly Agree/i)).toBeInTheDocument();
    expect(screen.getByText(/85%/i)).toBeInTheDocument();
    expect(screen.getByText(/Full Community Bivariate Matrix Unlocks In:/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulate 24h Unlock/i)).toBeInTheDocument();
  });

  it("renders premise challenge badge and challenge details during 24h locked window", () => {
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    render(
      <RevealGate
        isSubmitted={true}
        lockedUntil={futureDate}
        isPremiseChallenge={true}
        flagReason="FALSE_DICHOTOMY"
        suggestedAxisComment="Missing public transit and walking infrastructure perspective"
      />
    );

    expect(screen.getByRole("heading", { name: /Premise Challenge Recorded/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Premise Challenge Recorded — Community Results & Flag Telemetry Unlock in 24h/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/False Dichotomy/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing public transit and walking infrastructure perspective/i)).toBeInTheDocument();
    expect(screen.getByText(/Full Community Bivariate Matrix Unlocks In:/i)).toBeInTheDocument();
  });

  it("reveals both bivariate distribution and premise rejection breakdown bar when unlocked", async () => {
    render(
      <RevealGate
        isSubmitted={true}
        userVote={{ likertScore: 1, confidenceScore: 70 }}
        isPremiseChallenge={true}
        flagReason="FALSE_DICHOTOMY"
      />
    );

    // Click simulate unlock
    const unlockBtn = screen.getByText(/Simulate 24h Unlock/i);
    fireEvent.click(unlockBtn);

    // Verify both bivariate distribution and premise rejection breakdown bar are rendered
    expect(await screen.findByText(/Aggregated Bivariate Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/2D Sentiment × Conviction Density Matrix/i)).toBeInTheDocument();
    expect(screen.getByText(/Marginal Sentiment Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/Premise Rejection & Framing Telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/False Dichotomy \/ Missing Axis/i)).toBeInTheDocument();
    expect(screen.getByText(/★ YOUR CHALLENGE/i)).toBeInTheDocument();
    expect(screen.getByText(/Consensus Index:/i)).toBeInTheDocument();
    expect(screen.getByText(/Multi-Scale Locale Sentiment Rollup/i)).toBeInTheDocument();
    expect(screen.getByText(/Blast-Radius Proximity Divergence/i)).toBeInTheDocument();
  });

  it("preserves both vote coordinates and challenge details during locked state", () => {
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    render(
      <RevealGate
        isSubmitted={true}
        lockedUntil={futureDate}
        userVote={{ likertScore: 2, confidenceScore: 85 }}
        isPremiseChallenge={true}
        flagReason="FALSE_DICHOTOMY"
        suggestedAxisComment="Consider rural access"
      />
    );

    expect(screen.getByText(/Consider rural access/i)).toBeInTheDocument();
    expect(screen.getByText(/Strongly Agree/i)).toBeInTheDocument();
    expect(screen.getByText(/85%/i)).toBeInTheDocument();
  });

  it("renders server-supplied community results without fabricated 78.4% index and hides matrix when unavailable", () => {
    const pastDate = new Date(Date.now() - 3600 * 1000).toISOString();
    const { rerender } = render(
      <RevealGate
        isSubmitted={true}
        lockedUntil={pastDate}
        userVote={{ likertScore: 1, confidenceScore: 75 }}
        communityResults={{
          totalVotes: 20,
          meanLikert: 0.9,
          meanConfidence: 72.5,
          weightedSalience: 1.05,
          distribution: [
            { likertScore: -2, voteCount: 2, avgConfidence: 60, pctOfTotal: 10 },
            { likertScore: 1, voteCount: 10, avgConfidence: 75, pctOfTotal: 50 },
            { likertScore: 2, voteCount: 8, avgConfidence: 80, pctOfTotal: 40 },
          ],
        }}
      />
    );

    expect(screen.getByText(/20 validated responses/i)).toBeInTheDocument();
    expect(screen.getByText("+1.05")).toBeInTheDocument();
    expect(screen.getByTestId("unifying-consensus-card")).toBeInTheDocument();
    expect(screen.getByText(/Where We Agree/i)).toBeInTheDocument();
    expect(screen.queryByText("78.4%")).not.toBeInTheDocument();
    expect(screen.queryByText(/2D Sentiment × Conviction Density Matrix/i)).not.toBeInTheDocument();

    rerender(
      <RevealGate
        isSubmitted={true}
        lockedUntil={pastDate}
        userVote={{ likertScore: 1, confidenceScore: 75 }}
        communityResults={null}
      />
    );

    expect(screen.getByTestId("revealgate-results-unavailable")).toBeInTheDocument();
    expect(screen.queryByText("78.4%")).not.toBeInTheDocument();
    expect(screen.queryByText(/401 validated responses/i)).not.toBeInTheDocument();
  });

  it("propagates live-loaded locale records to UnifyingConsensusCard on challenge-only reveals", async () => {
    const spy = vi.spyOn(localeActions, "fetchPollResultsByLocale").mockResolvedValueOnce({
      success: true,
      granularity: "STATE",
      fallbackApplied: false,
      data: [
        {
          locale_bucket: "US-OH",
          participant_count: 35,
          vote_count: 30,
          flag_count: 5,
          mean_likert: 1.2,
          mean_confidence: 80,
          weighted_salience: 1.3,
          is_inside_blast_radius: true,
          shockwave_24h_likert: 1.4,
          settled_likert: 1.1,
        },
        {
          locale_bucket: "US-PA",
          participant_count: 25,
          vote_count: 22,
          flag_count: 3,
          mean_likert: 0.9,
          mean_confidence: 72,
          weighted_salience: 1.0,
          is_inside_blast_radius: false,
          shockwave_24h_likert: 1.0,
          settled_likert: 0.8,
        },
      ],
    });

    const pastDate = new Date(Date.now() - 3600 * 1000).toISOString();
    render(
      <RevealGate
        isSubmitted={true}
        lockedUntil={pastDate}
        pollId="poll-challenge-only"
        isPremiseChallenge={true}
        flagReason="FALSE_DICHOTOMY"
        communityResults={null}
      />
    );

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith("poll-challenge-only", "NATIONAL");
      expect(screen.getByTestId("unifying-consensus-card")).toHaveTextContent(
        "2/2 cohorts lean support"
      );
    });

    spy.mockRestore();
  });
});
