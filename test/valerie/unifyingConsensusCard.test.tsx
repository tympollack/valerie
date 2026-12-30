import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  UnifyingConsensusCard,
  computeCrossClusterAgreement,
} from "@/components/valerie/UnifyingConsensusCard";
import type { LocaleSentimentRecord } from "@/app/actions/valerieLocaleActions";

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

  it("renders high-contrast 'Where We Agree' card when cross-cluster support >= 70%", () => {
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
    expect(card).toBeInTheDocument();
    expect(card).toHaveTextContent("Where We Agree");
    expect(card).toHaveTextContent("80% shared support");
    expect(card).toHaveTextContent("20%");
  });

  it("computes cross-cluster opposition from localeRecords when communityResults is absent", () => {
    const records: LocaleSentimentRecord[] = [
      {
        locale_bucket: "US-OH",
        participant_count: 60,
        vote_count: 55,
        flag_count: 5,
        mean_likert: -1.1,
        mean_confidence: 80,
        weighted_salience: -1.2,
        is_inside_blast_radius: true,
        shockwave_24h_likert: -1.3,
        settled_likert: -1.0,
      },
      {
        locale_bucket: "US-PA",
        participant_count: 40,
        vote_count: 38,
        flag_count: 2,
        mean_likert: -0.6,
        mean_confidence: 70,
        weighted_salience: -0.7,
        is_inside_blast_radius: false,
        shockwave_24h_likert: -0.8,
        settled_likert: -0.5,
      },
    ];

    render(<UnifyingConsensusCard localeRecords={records} />);
    expect(screen.getByTestId("unifying-consensus-card")).toHaveTextContent("100% shared opposition");
  });
});
