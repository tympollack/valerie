import { createElement } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  isValerieMockMode,
  MOCK_POLLS,
  MOCK_BALLOT_RESPONSES,
  MOCK_PREMISE_FLAGS,
  MOCK_TOOLTIP_CACHE,
  MOCK_LOCALE_ROLLUPS,
  MOCK_SOVEREIGN_DECREE,
  getMockActivePacket,
  getMockPollById,
  getMockBallotForPoll,
  getMockDecreeById,
} from "@/lib/mock/valerieFixtures";
import { GET as getDecreePdf } from "@/app/api/decree/[id]/pdf/route";
import { LocaleSentimentExplorer } from "@/components/valerie/LocaleSentimentExplorer";
import { BivariatePollCard } from "@/components/valerie/BivariatePollCard";
import * as localeActions from "@/app/actions/valerieLocaleActions";
import * as voteActions from "@/app/actions/vote";

const SHA256_RE = /^[a-f0-9]{64}$/;

describe("lib/mock/valerieFixtures (TASK-VAL-SANDBOX-SEED-MOCK)", () => {
  const originalFlag = process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalFlag === undefined) {
      delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    } else {
      process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = originalFlag;
    }
  });

  it("gates mock mode strictly behind NEXT_PUBLIC_VALERIE_MOCK_MODE === 'true'", () => {
    delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    expect(isValerieMockMode()).toBe(false);

    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "false";
    expect(isValerieMockMode()).toBe(false);

    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    expect(isValerieMockMode()).toBe(true);
  });

  it("includes deterministic polls across all 4 geographic scope tiers", () => {
    const tiers = new Set(MOCK_POLLS.map((p) => p.scope_tier));
    expect(tiers).toEqual(new Set(["LOCAL", "STATE", "NATIONAL", "GLOBAL"]));

    const packet = getMockActivePacket();
    expect(packet.anchor_poll?.id).toBe("mock-poll-local-001");
    expect(packet.companion_polls).toHaveLength(2);
    expect(getMockPollById("mock-poll-state-002")?.scope_tier).toBe("STATE");
    expect(getMockPollById("nonexistent")).toBeNull();
  });

  it("includes both locked (<24h) and unlocked (>24h) ballot responses and SHA-256 tooltips", () => {
    expect(MOCK_BALLOT_RESPONSES.some((r) => !r.isUnlocked)).toBe(true);
    expect(MOCK_BALLOT_RESPONSES.some((r) => r.isUnlocked)).toBe(true);

    expect(MOCK_TOOLTIP_CACHE.length).toBeGreaterThanOrEqual(2);
    for (const item of MOCK_TOOLTIP_CACHE) {
      expect(item.original_text_hash).toMatch(SHA256_RE);
    }
  });

  it("keeps locked and unlocked ballot previews valid even after 2026-12-31", () => {
    const futureNowMs = Date.parse("2027-06-01T00:00:00.000Z");

    const lockedBallot = getMockBallotForPoll("mock-poll-local-001", futureNowMs);
    expect(lockedBallot).not.toBeNull();
    expect(lockedBallot!.isUnlocked).toBe(false);
    expect(Date.parse(lockedBallot!.lockedUntil)).toBeGreaterThan(futureNowMs);

    const unlockedBallot = getMockBallotForPoll("mock-poll-national-003", futureNowMs);
    expect(unlockedBallot).not.toBeNull();
    expect(unlockedBallot!.isUnlocked).toBe(true);
    expect(Date.parse(unlockedBallot!.lockedUntil)).toBeLessThanOrEqual(futureNowMs);

    expect(getMockBallotForPoll("missing-poll", futureNowMs)).toBeNull();
  });

  it("enforces K-anonymity (N >= 10) across every locale rollup and omits raw GPS fields", () => {
    for (const tier of ["LOCAL", "STATE", "NATIONAL", "GLOBAL"] as const) {
      expect(MOCK_LOCALE_ROLLUPS[tier].length).toBeGreaterThan(0);
      for (const row of MOCK_LOCALE_ROLLUPS[tier]) {
        expect(row.participant_count).toBeGreaterThanOrEqual(10);
      }
    }

    const serialized = JSON.stringify({
      polls: MOCK_POLLS,
      flags: MOCK_PREMISE_FLAGS,
      rollups: MOCK_LOCALE_ROLLUPS,
    });
    expect(serialized).not.toMatch(/"(lat|lng|latitude|longitude)"/);
  });

  it("resolves mock decree URL to the serving sandbox origin without targeting staging", () => {
    const relativeDecree = getMockDecreeById("mock-decree-001");
    expect(relativeDecree).toBe(MOCK_SOVEREIGN_DECREE);
    expect(relativeDecree?.verificationUrl).toBe("/decree/mock-decree-001");
    expect(relativeDecree?.verificationUrl).not.toContain("valerie-stag.sunshade.icu");

    const localDecree = getMockDecreeById("mock-decree-001", "http://localhost:3000/");
    expect(localDecree?.verificationUrl).toBe("http://localhost:3000/decree/mock-decree-001");

    expect(getMockDecreeById("unknown")).toBeNull();
    expect(MOCK_SOVEREIGN_DECREE.mrpMetrics.sampleSize).toBeGreaterThanOrEqual(250);
    expect(MOCK_SOVEREIGN_DECREE.mrpMetrics.supermajorityScore).toBeGreaterThanOrEqual(0.7);
    expect(MOCK_SOVEREIGN_DECREE.merkleRootHash).toMatch(SHA256_RE);
  });

  it("serves mock decree PDF with Cache-Control: no-store without hitting Supabase", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";

    const response = await getDecreePdf(
      new Request("http://localhost:3000/api/decree/mock-decree-001/pdf"),
      { params: Promise.resolve({ id: "mock-decree-001" }) }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Tamper-Evidence-Merkle-Root")).toBe(
      MOCK_SOVEREIGN_DECREE.merkleRootHash
    );

    const bytes = new Uint8Array(await response.arrayBuffer());
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
  });

  it("resolves all LocaleSentimentExplorer tiers from fixtures in mock mode and notifies onRecordsLoaded", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    const actionSpy = vi.spyOn(localeActions, "fetchPollResultsByLocale");
    const onRecordsLoaded = vi.fn();

    render(
      createElement(LocaleSentimentExplorer, {
        pollId: "mock-poll-national-003",
        initialGranularity: "NATIONAL",
        initialRecords: [],
        onRecordsLoaded,
      })
    );

    await waitFor(() => {
      expect(screen.getByText("US")).toBeInTheDocument();
      expect(onRecordsLoaded).toHaveBeenCalledWith(MOCK_LOCALE_ROLLUPS.NATIONAL, "NATIONAL");
    });

    fireEvent.click(screen.getByRole("button", { name: /State \/ Province/i }));
    await waitFor(() => {
      expect(screen.getByText("US-OH")).toBeInTheDocument();
      expect(onRecordsLoaded).toHaveBeenCalledWith(MOCK_LOCALE_ROLLUPS.STATE, "STATE");
    });

    fireEvent.click(screen.getByRole("button", { name: /Local \(H3 \/ County\)/i }));
    await waitFor(() => {
      expect(screen.getByText("872a1072bffffff")).toBeInTheDocument();
      expect(onRecordsLoaded).toHaveBeenCalledWith(MOCK_LOCALE_ROLLUPS.LOCAL, "LOCAL");
    });

    fireEvent.click(screen.getByRole("button", { name: /Global/i }));
    await waitFor(() => {
      expect(screen.getByText("GLOBAL")).toBeInTheDocument();
      expect(onRecordsLoaded).toHaveBeenCalledWith(MOCK_LOCALE_ROLLUPS.GLOBAL, "GLOBAL");
    });

    expect(actionSpy).not.toHaveBeenCalled();
  });

  it("advances sandbox BivariatePollCard packet locally in mock mode without calling castVote", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    const castVoteSpy = vi.spyOn(voteActions, "castVote");
    const packet = getMockActivePacket();

    render(
      createElement(BivariatePollCard, {
        pollId: packet.anchor_poll!.id,
        questionText: packet.anchor_poll!.question_text,
        category: packet.anchor_poll!.axis_category || "Civic Deliberation",
        companionPolls: packet.companion_polls,
        packetId: packet.packet_id ?? undefined,
        userContext: {
          authenticated: false,
          userId: null,
          email: null,
          displayName: null,
          isHumanVerified: false,
          verificationTier: "UNVERIFIED",
          trustState: "active",
        },
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /Commit & Seal Bivariate Vote/i }));

    await waitFor(() => {
      expect(screen.getByTestId("packet-progress-banner")).toHaveTextContent(
        /Up Next: Step 2 of 3/i
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByTestId("packet-step-badge")).toHaveTextContent(/Step 2 of 3/i);
    });

    fireEvent.click(screen.getByRole("button", { name: /Commit & Seal Bivariate Vote/i }));
    await waitFor(() => {
      expect(screen.getByTestId("packet-progress-banner")).toHaveTextContent(
        /Up Next: Step 3 of 3/i
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByTestId("packet-step-badge")).toHaveTextContent(/Step 3 of 3/i);
    });

    fireEvent.click(screen.getByRole("button", { name: /Commit & Seal Bivariate Vote/i }));
    await waitFor(() => {
      expect(screen.getByTestId("chapter-end-card")).toBeInTheDocument();
      const resultsLink = screen
        .getByRole("button", { name: /Explore Community Results/i })
        .closest("a");
      expect(resultsLink?.getAttribute("href")).toBe("/poll/mock-poll-national-003");
    });
    expect(castVoteSpy).not.toHaveBeenCalled();
  });
});
