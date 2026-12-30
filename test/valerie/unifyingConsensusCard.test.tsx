import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  UnifyingConsensusCard,
  computeCrossClusterAgreement,
} from "@/components/valerie/UnifyingConsensusCard";
import type { LocaleSentimentRecord } from "@/app/actions/valerieLocaleActions";

function makeLocale(
  bucket: string,
  participantCount: number,
  meanLikert: number
): LocaleSentimentRecord {
  return {
    locale_bucket: bucket,
    participant_count: participantCount,
    vote_count: participantCount,
    flag_count: 0,
    mean_likert: meanLikert,
    mean_confidence: 75,
    weighted_salience: meanLikert,
    is_inside_blast_radius: false,
    shockwave_24h_likert: meanLikert,
    settled_likert: meanLikert,
  };
}

describe("UnifyingConsensusCard (TASK-VAL-LOCALE-HEATMAP-UI)", () => {
  it("returns null when no real data is supplied or agreement is below 70%", () => {
    expect(computeCrossClusterAgreement(null, [])).toBeNull();

    const { container: emptyContainer } = render(<UnifyingConsensusCard />);
    expect(emptyContainer.firstChild).toBeNull();

    const { container: splitContainer } = render(
      <UnifyingConsensusCard
        communityResults={{
          totalVotes: 100,
          meanLikert: 0.1,
          meanConfidence: 65,
          weightedSalience: 0.15,
          distribution: [
            { likertScore: -2, voteCount: 25, avgConfidence: 70, pctOfTotal: 25 },
            { likertScore: -1, voteCount: 20, avgConfidence: 60, pctOfTotal: 20 },
            { likertScore: 1, voteCount: 30, avgConfidence: 60, pctOfTotal: 30 },
            { likertScore: 2, voteCount: 25, avgConfidence: 70, pctOfTotal: 25 },
          ],
        }}
      />
    );
    expect(splitContainer.firstChild).toBeNull();
  });

  it("uses unrounded percentage for the 70% threshold (142/203 = 69.9507% is excluded, 140/200 = 70% renders)", () => {
    const justBelow = computeCrossClusterAgreement({
      totalVotes: 203,
      meanLikert: 0.6,
      meanConfidence: 70,
      weightedSalience: 0.6,
      distribution: [
        { likertScore: -2, voteCount: 61, avgConfidence: 70, pctOfTotal: 30.05 },
        { likertScore: 2, voteCount: 142, avgConfidence: 70, pctOfTotal: 69.95 },
      ],
    });
    expect(justBelow).not.toBeNull();
    expect(justBelow!.rawAgreementPct).toBeLessThan(70);
    expect(justBelow!.agreementPct).toBe(70);

    const { container: belowContainer } = render(
      <UnifyingConsensusCard
        communityResults={{
          totalVotes: 203,
          meanLikert: 0.6,
          meanConfidence: 70,
          weightedSalience: 0.6,
          distribution: [
            { likertScore: -2, voteCount: 61, avgConfidence: 70, pctOfTotal: 30.05 },
            { likertScore: 2, voteCount: 142, avgConfidence: 70, pctOfTotal: 69.95 },
          ],
        }}
      />
    );
    expect(belowContainer.firstChild).toBeNull();

    render(
      <UnifyingConsensusCard
        communityResults={{
          totalVotes: 200,
          meanLikert: 0.6,
          meanConfidence: 70,
          weightedSalience: 0.6,
          distribution: [
            { likertScore: -2, voteCount: 60, avgConfidence: 70, pctOfTotal: 30 },
            { likertScore: 2, voteCount: 140, avgConfidence: 70, pctOfTotal: 70 },
          ],
        }}
      />
    );
    expect(screen.getByTestId("unifying-consensus-card")).toHaveTextContent("70% poll-wide support");
  });

  it("labels pooled-only tallies as poll-wide support, never as cross-cluster agreement", () => {
    render(
      <UnifyingConsensusCard
        communityResults={{
          totalVotes: 200,
          meanLikert: 1.2,
          meanConfidence: 78,
          weightedSalience: 1.3,
          distribution: [
            { likertScore: -2, voteCount: 20, avgConfidence: 70, pctOfTotal: 10 },
            { likertScore: 0, voteCount: 20, avgConfidence: 55, pctOfTotal: 10 },
            { likertScore: 1, voteCount: 80, avgConfidence: 75, pctOfTotal: 40 },
            { likertScore: 2, voteCount: 80, avgConfidence: 85, pctOfTotal: 40 },
          ],
        }}
      />
    );

    const card = screen.getByTestId("unifying-consensus-card");
    expect(card).toHaveTextContent("Where We Agree");
    expect(card).toHaveTextContent("Recorded Poll-Wide Support");
    expect(card).toHaveTextContent("80% poll-wide support");
    expect(card).not.toHaveTextContent("Cross-Cluster Locale Alignment");
  });

  it("hides card when two locales split opposite ways even if pooled votes hit 80%", () => {
    const { container } = render(
      <UnifyingConsensusCard
        communityResults={{
          totalVotes: 100,
          meanLikert: 1.0,
          meanConfidence: 80,
          weightedSalience: 1.0,
          distribution: [
            { likertScore: -2, voteCount: 20, avgConfidence: 80, pctOfTotal: 20 },
            { likertScore: 2, voteCount: 80, avgConfidence: 80, pctOfTotal: 80 },
          ],
        }}
        localeRecords={[
          makeLocale("US-OH", 80, 1.5),
          makeLocale("US-TX", 20, -1.5),
        ]}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it("renders Cross-Cluster Locale Alignment when >= 2 aligned K-anonymous locales meet >= 70%", () => {
    render(
      <UnifyingConsensusCard
        localeRecords={[
          makeLocale("US-OH", 60, -1.1),
          makeLocale("US-PA", 40, -0.6),
        ]}
      />
    );

    const card = screen.getByTestId("unifying-consensus-card");
    expect(card).toHaveTextContent("Cross-Cluster Locale Alignment");
    expect(card).toHaveTextContent("2/2 cohorts lean opposition");
    expect(card).toHaveTextContent("2 of 2 geographic cohorts lean toward opposition");
  });
});
