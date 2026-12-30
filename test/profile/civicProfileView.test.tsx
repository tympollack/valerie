import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CivicCalibrationCard } from "@/components/valerie/CivicCalibrationCard";
import { CivicMilestonesGrid } from "@/components/valerie/CivicMilestonesGrid";
import type { CivicProfileData } from "@/app/actions/valerieProfileActions";

const SAMPLE_PROFILE: CivicProfileData = {
  userId: "usr-tymz",
  totalVotes: 12,
  sealedCount: 2,
  unlockedCount: 10,
  meanConfidence: 74.2,
  stddevConfidence: 15.1,
  highConvictionCount: 3,
  flagCount: 1,
  archetypeBreakdown: [
    { archetype: "Bedrock Conviction", count: 5, percentage: 41.7 },
    { archetype: "Deliberate Equilibrium", count: 4, percentage: 33.3 },
    { archetype: "Principled Dissent", count: 3, percentage: 25.0 },
  ],
  domainParticipation: [
    { domain: "CIVIC_INFRASTRUCTURE", count: 7, percentage: 58.3 },
    { domain: "HEALTHCARE", count: 5, percentage: 41.7 },
  ],
  milestones: {
    FIRST_BALLOT_SEALED: {
      unlocked: true,
      unlockedAt: "2026-11-01T10:00:00.000Z",
    },
    PACKET_COMPLETER: {
      unlocked: true,
      unlockedAt: "2026-11-03T12:00:00.000Z",
    },
    MEASURED_DELIBERATOR: {
      unlocked: false,
      unlockedAt: null,
    },
    PREMISE_AUDITOR: {
      unlocked: true,
      unlockedAt: "2026-11-05T09:00:00.000Z",
    },
  },
};

describe("CivicCalibrationCard", () => {
  it("renders plain-language certainty readout, archetypes, and domain pills with zero jargon", () => {
    const { container } = render(<CivicCalibrationCard profile={SAMPLE_PROFILE} />);

    expect(screen.getByText("Your Civic Calibration")).toBeInTheDocument();
    expect(container.textContent).toContain("Your typical certainty sits at 74% across 12 civic measures.");
    expect(screen.getByText("Bedrock Conviction")).toBeInTheDocument();
    expect(screen.getByText("Deliberate Equilibrium")).toBeInTheDocument();
    expect(screen.getByText("Principled Dissent")).toBeInTheDocument();
    expect(screen.getByText("Civic Infrastructure")).toBeInTheDocument();
    expect(screen.getByText("Healthcare")).toBeInTheDocument();
    expect(screen.getByText(/3 high-conviction anchors/i)).toBeInTheDocument();

    // Pap Test: zero raw statistical jargon
    expect(container.textContent).not.toMatch(/z-score|stddev|standard deviation|xp\b/i);
  });

  it("renders calm empty state when citizen has zero sealed ballots", () => {
    render(
      <CivicCalibrationCard
        profile={{
          ...SAMPLE_PROFILE,
          totalVotes: 0,
          sealedCount: 0,
          unlockedCount: 0,
          meanConfidence: 0,
          highConvictionCount: 0,
          archetypeBreakdown: [],
          domainParticipation: [],
        }}
      />
    );

    expect(screen.getByText("No sealed ballots yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Browse Deliberations/i })).toHaveAttribute("href", "/");
  });
});

describe("CivicMilestonesGrid", () => {
  it("renders dignified earned/unearned milestones and discreet Hub achievements link", () => {
    render(
      <CivicMilestonesGrid
        milestones={SAMPLE_PROFILE.milestones}
        hubUrl="https://hub-stag.sunshade.icu"
      />
    );

    expect(screen.getByText("Civic Milestones")).toBeInTheDocument();
    expect(screen.getByText("3 of 4 earned")).toBeInTheDocument();
    expect(screen.getByText("First Ballot Sealed")).toBeInTheDocument();
    expect(screen.getByText("District Packet Complete")).toBeInTheDocument();
    expect(screen.getByText("Measured Observer")).toBeInTheDocument();
    expect(screen.getByText("Premise Auditor")).toBeInTheDocument();

    const hubLink = screen.getByRole("link", {
      name: /View ecosystem-wide achievements on SunShade Hub/i,
    });
    expect(hubLink).toHaveAttribute("href", "https://hub-stag.sunshade.icu/dashboard");
  });
});
