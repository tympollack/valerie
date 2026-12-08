import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { BivariatePollCard } from "./BivariatePollCard";

const mockCastVote = vi.fn();
const mockSubmitVote = vi.fn();
const mockFlagPollWithCommitGate = vi.fn();

// Mock server actions
vi.mock("@/app/actions/vote", () => ({
  castVote: (...args: any[]) => mockCastVote(...args),
  submitVote: (...args: any[]) => mockSubmitVote(...args),
}));

vi.mock("@/app/actions/valerieFlagActions", () => ({
  flagPollWithCommitGate: (...args: any[]) => mockFlagPollWithCommitGate(...args),
  VALID_FLAG_REASONS: ["LOADED_FRAMING", "FALSE_DICHOTOMY", "DISPUTED_PREMISE", "LOCALE_MISMATCH"],
}));

describe("BivariatePollCard Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCastVote.mockResolvedValue({
      success: true,
      lockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    mockSubmitVote.mockResolvedValue({
      success: true,
      lockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    mockFlagPollWithCommitGate.mockResolvedValue({
      success: true,
      lockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      flagId: "flag-abc-123",
    });
  });

  it("renders poll category, interactive question, bivariate controls, and Challenge button", () => {
    render(
      <BivariatePollCard
        pollId="test-poll-1"
        questionText="Should the city implement [[congestion pricing]]?"
        category="Urban Transportation"
      />
    );

    expect(screen.getByText(/Urban Transportation/i)).toBeInTheDocument();
    expect(screen.getByText(/congestion pricing/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Sentiment Direction/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Certainty & Importance/i)).toBeInTheDocument();
    expect(screen.getByText(/Commit & Seal Bivariate Vote/i)).toBeInTheDocument();
    expect(screen.getByText(/Challenge Premise \/ Framing/i)).toBeInTheDocument();
  });

  it("completely omits community vote results from DOM prior to submission", () => {
    render(
      <BivariatePollCard
        pollId="test-poll-1"
        questionText="Should the downtown transit core be pedestrianized?"
      />
    );

    // Verify community aggregate distribution and matrix are absent from the DOM
    expect(screen.queryByText(/Aggregated Bivariate Distribution/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Marginal Sentiment Distribution/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/2D Sentiment × Conviction Density Matrix/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Blind Voting/i)).toBeInTheDocument();
  });

  it("updates Likert scale selection when clicking step buttons", () => {
    render(
      <BivariatePollCard
        pollId="test-poll-1"
        questionText="Test Question"
      />
    );

    // Find and click Strongly Agree (+2) button
    const stronglyAgreeBtn = screen.getByRole("radio", { name: "Strongly Agree" });
    fireEvent.click(stronglyAgreeBtn);

    expect(stronglyAgreeBtn).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/\+2 : SA/i)).toBeInTheDocument();
  });

  it("updates confidence slider value and tier descriptor", () => {
    render(
      <BivariatePollCard
        pollId="test-poll-1"
        questionText="Test Question"
      />
    );

    const slider = screen.getByLabelText(/Confidence gauge slider/i);
    act(() => {
      fireEvent.change(slider, { target: { value: "90" } });
    });

    expect(screen.getAllByText(/90%/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Absolute Conviction/i).length).toBeGreaterThanOrEqual(1);
  });

  it("dispatches vote through Server Action castVote and renders locked countdown", async () => {
    const onVoteSuccess = vi.fn();

    render(
      <BivariatePollCard
        pollId="poll-abc-123"
        questionText="Test Civic Question"
        onVoteSuccess={onVoteSuccess}
      />
    );

    // Select Agree (+1)
    const agreeBtn = screen.getByRole("radio", { name: "Agree" });
    fireEvent.click(agreeBtn);

    // Set Confidence to 80%
    const slider = screen.getByLabelText(/Confidence gauge slider/i);
    fireEvent.change(slider, { target: { value: "80" } });

    // Submit vote
    const submitBtn = screen.getByText(/Commit & Seal Bivariate Vote/i);
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    // Verify castVote was invoked with correct arguments
    expect(mockCastVote).toHaveBeenCalledWith(
      expect.objectContaining({
        pollId: "poll-abc-123",
        likertScore: 1,
        confidenceScore: 80,
      })
    );

    // Post-submission, render locked countdown timer
    await waitFor(() => {
      expect(screen.getByText(/Bivariate Vote Sealed/i)).toBeInTheDocument();
      expect(screen.getByText(/Full Community Bivariate Matrix Unlocks In:/i)).toBeInTheDocument();
    });

    expect(onVoteSuccess).toHaveBeenCalled();
  });

  it("does not bypass commit gate on failed vote submission and displays error", async () => {
    mockCastVote.mockResolvedValueOnce({
      success: false,
      error: "You must be signed in to vote.",
    });

    render(
      <BivariatePollCard
        pollId="poll-failed-test"
        questionText="Protected Gate Question"
      />
    );

    const submitBtn = screen.getByText(/Commit & Seal Bivariate Vote/i);
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    // Error must be displayed and locked countdown/reveal must NOT be shown
    expect(screen.getByText(/You must be signed in to vote/i)).toBeInTheDocument();
    expect(screen.queryByText(/Bivariate Vote Sealed/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Commit & Seal Bivariate Vote/i)).toBeInTheDocument();
  });

  it("toggles PremiseChallengeDrawer and renders 4 diagnostic pills", async () => {
    render(
      <BivariatePollCard
        pollId="poll-flag-test"
        questionText="Controversial Civic Proposal"
      />
    );

    // Drawer should initially not be visible
    expect(screen.queryByText(/Loaded Framing/i)).not.toBeInTheDocument();

    // Click Challenge Premise / Framing button
    const challengeBtn = screen.getByText(/Challenge Premise \/ Framing/i);
    fireEvent.click(challengeBtn);

    // 4 diagnostic pills should now be visible
    expect(screen.getByText(/Loaded Framing/i)).toBeInTheDocument();
    expect(screen.getByText(/Loaded or emotionally manipulative wording/i)).toBeInTheDocument();

    expect(screen.getByText(/False Dichotomy/i)).toBeInTheDocument();
    expect(screen.getByText(/Forces a binary choice \/ misses a key perspective/i)).toBeInTheDocument();

    expect(screen.getByText(/Disputed Premise/i)).toBeInTheDocument();
    expect(screen.getByText(/Underlying factual premise is disputed/i)).toBeInTheDocument();

    expect(screen.getByText(/Locale Mismatch/i)).toBeInTheDocument();
    expect(screen.getByText(/Not applicable to this geographic scope/i)).toBeInTheDocument();
  });

  it("reveals missing perspective textarea when FALSE_DICHOTOMY is selected", async () => {
    render(
      <BivariatePollCard
        pollId="poll-flag-test"
        questionText="Controversial Civic Proposal"
      />
    );

    // Open drawer
    fireEvent.click(screen.getByText(/Challenge Premise \/ Framing/i));

    // Textarea should not be visible before selecting FALSE_DICHOTOMY
    expect(screen.queryByLabelText(/What perspective or axis is missing\?/i)).not.toBeInTheDocument();

    // Click False Dichotomy pill
    fireEvent.click(screen.getByText(/False Dichotomy/i));

    // Textarea must now be visible with 240 char limit
    const axisInput = screen.getByLabelText(/What perspective or axis is missing\?/i);
    expect(axisInput).toBeInTheDocument();
    expect(axisInput).toHaveAttribute("maxLength", "240");
  });

  it("submits premise challenge via flagPollWithCommitGate and transitions directly to RevealGate with badge", async () => {
    const onFlagSuccess = vi.fn();

    render(
      <BivariatePollCard
        pollId="poll-flag-123"
        questionText="Civic Proposition"
        onFlagSuccess={onFlagSuccess}
      />
    );

    // Open challenge drawer
    fireEvent.click(screen.getByText(/Challenge Premise \/ Framing/i));

    // Select False Dichotomy
    fireEvent.click(screen.getByText(/False Dichotomy/i));

    // Fill missing perspective
    const axisInput = screen.getByLabelText(/What perspective or axis is missing\?/i);
    fireEvent.change(axisInput, { target: { value: "A hybrid zoning approach is needed" } });

    // Submit challenge
    const recordBtn = screen.getByText(/Record Premise Challenge/i);
    await act(async () => {
      fireEvent.click(recordBtn);
    });

    // Verify flagPollWithCommitGate was called with structured arguments
    expect(mockFlagPollWithCommitGate).toHaveBeenCalledWith(
      expect.objectContaining({
        pollId: "poll-flag-123",
        flagReason: "FALSE_DICHOTOMY",
        suggestedAxisComment: "A hybrid zoning approach is needed",
      })
    );

    // Transitions card smoothly into RevealGate locked state with required badge
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Premise Challenge Recorded/i })).toBeInTheDocument();
      expect(
        screen.getByText(/Premise Challenge Recorded — Community Results & Flag Telemetry Unlock in 24h/i)
      ).toBeInTheDocument();
      expect(screen.getByText(/A hybrid zoning approach is needed/i)).toBeInTheDocument();
      expect(screen.getByText(/Full Community Bivariate Matrix Unlocks In:/i)).toBeInTheDocument();
    });

    expect(onFlagSuccess).toHaveBeenCalledWith({
      flagReason: "FALSE_DICHOTOMY",
      suggestedAxisComment: "A hybrid zoning approach is needed",
    });
  });

  it("renders dynamic Civic Stance Archetype pill and updates to Bedrock Conviction when Likert is +2 and Confidence is 85%", async () => {
    render(
      <BivariatePollCard
        pollId="test-poll-stance"
        questionText="Civic Stance Test"
      />
    );

    // Initial state: likert = 0, confidence = 75% -> Deliberate Equilibrium
    const stancePill = screen.getByTestId("stance-archetype-pill");
    expect(stancePill).toHaveTextContent("Deliberate Equilibrium");

    // Move Likert to Strongly Agree (+2)
    const stronglyAgreeBtn = screen.getByRole("radio", { name: "Strongly Agree" });
    fireEvent.click(stronglyAgreeBtn);

    // Move Confidence to 85%
    const slider = screen.getByLabelText(/Confidence gauge slider/i);
    act(() => {
      fireEvent.change(slider, { target: { value: "85" } });
    });

    // Acceptance criterion: dynamically displays 'Bedrock Conviction'
    expect(screen.getByTestId("stance-archetype-pill")).toHaveTextContent("Bedrock Conviction");

    // Contextual weight profile readout
    expect(screen.getByTestId("stance-relative-weight")).toHaveTextContent("Primary Personal Anchor");
  });

  it("dynamically displays Principled Dissent and Grounded Skepticism across confidence changes for negative likert", async () => {
    render(
      <BivariatePollCard
        pollId="test-poll-dissent"
        questionText="Dissent Stance Test"
      />
    );

    // Click Disagree (-1)
    const disagreeBtn = screen.getByRole("radio", { name: "Disagree" });
    fireEvent.click(disagreeBtn);

    // Confidence 75% -> High confidence negative -> Principled Dissent
    expect(screen.getByTestId("stance-archetype-pill")).toHaveTextContent("Principled Dissent");

    // Change confidence to 50% -> Mid confidence negative -> Grounded Skepticism
    const slider = screen.getByLabelText(/Confidence gauge slider/i);
    act(() => {
      fireEvent.change(slider, { target: { value: "50" } });
    });

    expect(screen.getByTestId("stance-archetype-pill")).toHaveTextContent("Grounded Skepticism");
    expect(screen.getByTestId("stance-relative-weight")).toHaveTextContent("Standard Civic Stance");
  });

  it("calculates within-subject dynamic Z-score when historicalBaseline is provided", () => {
    render(
      <BivariatePollCard
        pollId="test-poll-baseline"
        questionText="Historical Baseline Test"
        historicalBaseline={{ mean: 50, stddev: 10 }}
      />
    );

    // Initial slider is 75%: (75 - 50) / 10 = +2.5 >= 1.5 -> Primary Personal Anchor
    expect(screen.getByTestId("stance-relative-weight")).toHaveTextContent("Primary Personal Anchor");

    // Change slider to 55%: (55 - 50) / 10 = +0.5 < 1.5 and 55 < 85 -> Standard Civic Stance
    const slider = screen.getByLabelText(/Confidence gauge slider/i);
    act(() => {
      fireEvent.change(slider, { target: { value: "55" } });
    });

    expect(screen.getByTestId("stance-relative-weight")).toHaveTextContent("Standard Civic Stance");
  });

  it("batch-fetches cached terms and highlights matching proposition words with dotted underline", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        definitions: {
          reciprocity:
            "Reciprocity is a principle where two parties exchange mutual concessions.",
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-reciprocity"
          questionText="Governments should adhere to principles of reciprocity in international relations."
        />
      );

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringMatching(/^\/api\/simplify-word\?words=.*&level=general$/)
        );
      });

      const termButton = await screen.findByRole("button", {
        name: "reciprocity",
      });
      expect(termButton).toHaveClass("decoration-dotted", "decoration-cyan-400");

      // Inspecting the term displays the definition callout without extra POST
      fireEvent.click(termButton);

      const callout = await screen.findByTestId("active-term-definition");
      expect(callout).toHaveTextContent("reciprocity:");
      expect(callout).toHaveTextContent(
        "Reciprocity is a principle where two parties exchange mutual concessions."
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Closing the callout dismisses it
      fireEvent.click(
        screen.getByRole("button", { name: /Close term definition/i })
      );
      expect(
        screen.queryByTestId("active-term-definition")
      ).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("requests and highlights cached multi-word phrases longest-first", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        definitions: {
          "eminent domain":
            "Eminent domain is the government power to take private property for public use with compensation.",
          domain: "A domain is an area of control or knowledge.",
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-eminent-domain"
          questionText="Should the city use eminent domain to protect the transit corridor?"
        />
      );

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringMatching(/^\/api\/simplify-word\?words=.*&level=general$/)
        );
      });

      const requestUrl = mockFetch.mock.calls[0][0] as string;
      const params = new URLSearchParams(requestUrl.split("?")[1]);
      expect(params.get("words")).toContain("eminent domain");

      const phraseButton = await screen.findByRole("button", {
        name: "eminent domain",
      });
      expect(phraseButton).toHaveClass("decoration-dotted", "decoration-cyan-400");
      expect(
        screen.queryByRole("button", { name: "domain" })
      ).not.toBeInTheDocument();

      fireEvent.click(phraseButton);

      const callout = await screen.findByTestId("active-term-definition");
      expect(callout).toHaveTextContent("eminent domain:");
      expect(callout).toHaveTextContent(
        "Eminent domain is the government power to take private property for public use with compensation."
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("prefers longer cached phrases over shorter built-in glossary entries like zoning ordinance", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        definitions: {
          "zoning ordinance":
            "A zoning ordinance is a local law defining permitted land uses and building rules across districts.",
          zoning: "Municipal regulations that dictate how property can be used.",
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-zoning-ordinance"
          questionText="Should the city revise its zoning ordinance to allow mixed-use housing near transit?"
        />
      );

      const phraseButton = await screen.findByRole("button", {
        name: "zoning ordinance",
      });
      expect(phraseButton).toHaveClass("decoration-dotted", "decoration-cyan-400");
      expect(
        screen.queryByRole("button", { name: "Learn about zoning" })
      ).not.toBeInTheDocument();

      fireEvent.click(phraseButton);

      const callout = await screen.findByTestId("active-term-definition");
      expect(callout).toHaveTextContent("zoning ordinance:");
      expect(callout).toHaveTextContent(
        "A zoning ordinance is a local law defining permitted land uses and building rules across districts."
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserves explicit bracket markup and glossary-only tooltips alongside cached terms", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        definitions: {
          "eminent domain":
            "Eminent domain is the government power to take private property for public use with compensation.",
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-mixed-markup"
          questionText="Should [[congestion pricing]] fund zoning reforms and eminent domain acquisitions?"
        />
      );

      expect(
        screen.getByRole("button", { name: "Learn about congestion pricing" })
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Learn about zoning" })
      ).toBeInTheDocument();

      const cachedButton = await screen.findByRole("button", {
        name: "eminent domain",
      });
      expect(cachedButton).toHaveClass("decoration-dotted", "decoration-cyan-400");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("includes cached phrases with short constituent words like due process as one interactive phrase", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        definitions: {
          "due process":
            "Due process guarantees fair legal procedures before the government deprives someone of rights or property.",
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-due-process"
          questionText="Should municipal licensing boards guarantee due process before revoking permits?"
        />
      );

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringMatching(/^\/api\/simplify-word\?words=.*&level=general$/)
        );
      });

      const requestUrl = mockFetch.mock.calls[0][0] as string;
      const words = (new URLSearchParams(requestUrl.split("?")[1]).get("words") || "").split(",");
      expect(words).toContain("due process");
      expect(words).not.toContain("due");

      const phraseButton = await screen.findByRole("button", {
        name: "due process",
      });
      expect(phraseButton).toHaveClass("decoration-dotted", "decoration-cyan-400");

      fireEvent.click(phraseButton);

      const callout = await screen.findByTestId("active-term-definition");
      expect(callout).toHaveTextContent("due process:");
      expect(callout).toHaveTextContent(
        "Due process guarantees fair legal procedures before the government deprives someone of rights or property."
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fetches bounded batches so a prewarmed three-word term near the end of a full-length question is highlighted", async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      const params = new URLSearchParams(url.split("?")[1]);
      const words = (params.get("words") || "").split(",").filter(Boolean);
      const definitions: Record<string, string> = {};
      if (words.includes("carbon border adjustment")) {
        definitions["carbon border adjustment"] =
          "A carbon border adjustment applies a tariff on imported goods based on their embedded emissions.";
      }
      return {
        ok: true,
        json: async () => ({ definitions }),
      };
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-carbon-border"
          questionText="Should regional industrial manufacturers and municipal utility providers adopt strict emissions accounting rules alongside a carbon border adjustment?"
        />
      );

      const phraseButton = await screen.findByRole("button", {
        name: "carbon border adjustment",
      });
      expect(phraseButton).toHaveClass("decoration-dotted", "decoration-cyan-400");
      expect(mockFetch.mock.calls.length).toBeGreaterThan(1);

      for (const [url] of mockFetch.mock.calls) {
        const words = (
          new URLSearchParams((url as string).split("?")[1]).get("words") || ""
        )
          .split(",")
          .filter(Boolean);
        expect(words.length).toBeLessThanOrEqual(40);
      }

      const callCountAfterBatch = mockFetch.mock.calls.length;
      fireEvent.click(phraseButton);

      const callout = await screen.findByTestId("active-term-definition");
      expect(callout).toHaveTextContent("carbon border adjustment:");
      expect(callout).toHaveTextContent(
        "A carbon border adjustment applies a tariff on imported goods based on their embedded emissions."
      );
      expect(mockFetch).toHaveBeenCalledTimes(callCountAfterBatch);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("matches hyphenated built-in glossary terms unless a longer cached compound replaces them", async () => {
    const mockEmptyFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ definitions: {} }),
    });
    vi.stubGlobal("fetch", mockEmptyFetch);

    try {
      const { unmount } = render(
        <BivariatePollCard
          pollId="test-poll-hyphen-glossary"
          questionText="Should the council update zoning-related permits?"
        />
      );

      const glossaryBtn = await screen.findByRole("button", {
        name: "Learn about zoning",
      });
      expect(glossaryBtn).toHaveTextContent("zoning");
      unmount();

      const mockCachedFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          definitions: {
            "zoning-related":
              "Zoning-related refers to land-use rules tied to municipal zoning classifications.",
          },
        }),
      });
      vi.stubGlobal("fetch", mockCachedFetch);

      render(
        <BivariatePollCard
          pollId="test-poll-hyphen-cached"
          questionText="Should the council update zoning-related permits?"
        />
      );

      const cachedBtn = await screen.findByRole("button", {
        name: "zoning-related",
      });
      expect(cachedBtn).toHaveClass("decoration-dotted", "decoration-cyan-400");
      expect(
        screen.queryByRole("button", { name: "Learn about zoning" })
      ).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserves exact built-in glossary match offsets after Unicode capital dotted I", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ definitions: {} }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      render(
        <BivariatePollCard
          pollId="test-poll-unicode-dotted-i"
          questionText="Should İstanbul revise zoning rules?"
        />
      );

      const glossaryBtn = await screen.findByRole("button", {
        name: "Learn about zoning",
      });
      expect(glossaryBtn).toHaveTextContent(/^zoning\??$/);
      expect(glossaryBtn.textContent?.replace(/\?$/, "")).toBe("zoning");
      expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
        "Should İstanbul revise zoning? rules?"
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
