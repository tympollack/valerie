import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PollClarifierDrawer } from "@/components/valerie/PollClarifierDrawer";
import { resetClarifierPersonaMemoryFallback } from "@/hooks/useClarifierPersona";
import { CLARIFIER_PERSONA_STORAGE_KEY } from "@/lib/valerie/pollClarifier";

describe("PollClarifierDrawer (TASK-VAL-CLARIFIER-UI)", () => {
  const originalMock = process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    resetClarifierPersonaMemoryFallback();
    delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    resetClarifierPersonaMemoryFallback();
    if (originalMock === undefined) delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    else process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = originalMock;
  });

  it("toggles cleanly with zero-shift grid accordion, accessible aria state, and quick-action chips", () => {
    render(
      <PollClarifierDrawer
        pollId="poll-ui-1"
        questionText="Should the city expand pedestrian-only hours on Main Street?"
      />
    );

    const drawer = screen.getByTestId("poll-clarifier-drawer");
    expect(drawer).toHaveStyle({ contain: "layout" });

    const toggle = screen.getByTestId("poll-clarifier-toggle");
    expect(toggle).toHaveTextContent(/Ask Clarence how this impacts your wallet/i);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveClass("min-h-[44px]");

    const panel = document.getElementById("poll-clarifier-panel");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(panel).toHaveClass("grid-rows-[0fr]");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("aria-hidden", "false");
    expect(panel).toHaveClass("grid-rows-[1fr]");

    expect(screen.getByRole("button", { name: /Tax \/ Wallet Impact/i })).toHaveClass("min-h-[44px]", "text-sm");
    expect(screen.getByRole("button", { name: /Who Drafted This\?/i })).toHaveClass("min-h-[44px]", "text-sm");
    expect(screen.getByRole("button", { name: "Explain this in plain English" })).toHaveClass("min-h-[44px]", "text-sm");
  });

  it("persists [ Clarence | Clarise ] persona preference and syncs across mounted drawers", () => {
    const { unmount } = render(
      <>
        <PollClarifierDrawer pollId="poll-sync-a" questionText="Question A" />
        <PollClarifierDrawer pollId="poll-sync-b" questionText="Question B" />
      </>
    );

    const clariseRadios = screen.getAllByRole("radio", { name: "Clarise" });
    fireEvent.click(clariseRadios[0]);

    expect(window.localStorage.getItem(CLARIFIER_PERSONA_STORAGE_KEY)).toBe("clarise");

    // Both sibling drawers sync immediately to Clarise
    const toggles = screen.getAllByTestId("poll-clarifier-toggle");
    expect(toggles[0]).toHaveTextContent(/Ask Clarise how this impacts your wallet/i);
    expect(toggles[1]).toHaveTextContent(/Ask Clarise how this impacts your wallet/i);

    unmount();

    // Fresh mount restores Clarise from localStorage
    render(<PollClarifierDrawer pollId="poll-sync-c" questionText="Question C" />);
    expect(screen.getByTestId("poll-clarifier-toggle")).toHaveTextContent(
      /Ask Clarise how this impacts your wallet/i
    );
    expect(screen.getByRole("radio", { name: "Clarise" })).toHaveAttribute("aria-checked", "true");
  });

  it("calls /api/poll/[id]/clarify with selected persona on quick-action chip click and renders large readable answer", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: "Funding comes from existing municipal maintenance funds.",
        source: "cache-semantic",
        cached: true,
        persona: "clarise",
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <PollClarifierDrawer
        pollId="poll-ui-2"
        questionText="Should the city repair Main Street sidewalks?"
      />
    );

    fireEvent.click(screen.getByRole("radio", { name: "Clarise" }));
    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    fireEvent.click(screen.getByRole("button", { name: /Who Drafted This\?/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/poll/poll-ui-2/clarify",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            question: "Who drafted or sponsored this ballot measure?",
            persona: "clarise",
            questionText: "Should the city repair Main Street sidewalks?",
          }),
        })
      );
      const answerEl = screen.getByText("Funding comes from existing municipal maintenance funds.");
      expect(answerEl).toBeInTheDocument();
      expect(answerEl).toHaveClass("text-base");
      expect(screen.getByText("Instant Cache")).toBeInTheDocument();
    });
  });

  it("handles custom questions in mock mode without network calls", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(
      <PollClarifierDrawer
        pollId="poll-mock-3"
        questionText="Should the city adopt time-of-use utility pricing?"
      />
    );

    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    const input = screen.getByLabelText("Ask a question about this ballot");
    fireEvent.change(input, { target: { value: "How should I vote?" } });
    fireEvent.click(screen.getByRole("button", { name: /^Ask$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("clarifier-response-card")).toHaveTextContent(
        /does not tell you how to vote/i
      );
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("opens Hub Advocate Concierge handoff panel from local neighbor advocate escalation link without leaking ballot ID or summary in URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <PollClarifierDrawer
        pollId="poll-ui-4"
        questionText="Should zoning allow four-plex housing near transit stops?"
      />
    );

    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Still confused\? Request a check-in from your local neighbor advocate/i,
      })
    );

    const panel = screen.getByTestId("hub-advocate-panel");
    expect(panel).toBeInTheDocument();
    const summaryField = screen.getByLabelText("Question summary for your local advocate") as HTMLTextAreaElement;
    expect(summaryField.value).toContain("four-plex housing near transit stops");

    const link = screen.getByRole("link", { name: /Open Hub Advocate Concierge/i });
    expect(link.getAttribute("href")).toBe("https://hub.sunshade.icu/concierge");
    expect(link).toHaveClass("min-h-[44px]");

    fireEvent.click(screen.getByRole("button", { name: /Copy Question/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("[Ballot poll-ui-4]")
      );
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("four-plex housing near transit stops")
      );
      expect(screen.getByRole("status")).toHaveTextContent(/Question copied/i);
    });
  });

  it("shows selectable manual-copy handoff text when clipboard write fails or is unavailable", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Permission denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <PollClarifierDrawer
        pollId="poll-ui-5"
        questionText="Should bike lanes replace street parking on Elm Ave?"
      />
    );

    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Still confused\? Request a check-in from your local neighbor advocate/i,
      })
    );
    fireEvent.click(screen.getByRole("button", { name: /Copy Question/i }));

    await waitFor(() => {
      const manualInput = screen.getByTestId("hub-advocate-manual-copy") as HTMLInputElement;
      expect(manualInput.readOnly).toBe(true);
      expect(manualInput.value).toContain("[Ballot poll-ui-5]");
      expect(manualInput.value).toContain("bike lanes replace street parking on Elm Ave");
      expect(screen.getByRole("alert")).toHaveTextContent(/Clipboard access is unavailable/i);
    });

    const link = screen.getByRole("link", { name: /Open Hub Advocate Concierge/i });
    expect(link.getAttribute("href")).toBe("https://hub.sunshade.icu/concierge");
  });

  it("switches persona in memory and sends the selected persona when localStorage.setItem throws", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: "Clarise reviewed the statutory clauses.",
        source: "gemini",
        cached: false,
        persona: "clarise",
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <PollClarifierDrawer
        pollId="poll-blocked-storage"
        questionText="Should the city adopt new transit zoning rules?"
      />
    );

    const clariseRadio = screen.getByRole("radio", { name: "Clarise" });
    fireEvent.click(clariseRadio);

    expect(clariseRadio).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("poll-clarifier-toggle")).toHaveTextContent(
      /Ask Clarise how this impacts your wallet/i
    );

    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    fireEvent.click(screen.getByRole("button", { name: /Tax \/ Wallet Impact/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/poll/poll-blocked-storage/clarify",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            question: "How does this impact taxes and my wallet?",
            persona: "clarise",
            questionText: "Should the city adopt new transit zoning rules?",
          }),
        })
      );
    });
  });

  it("supports roving tabIndex and arrow-key switching on the persona radiogroup", () => {
    render(
      <PollClarifierDrawer
        pollId="poll-a11y-radio"
        questionText="Should the city expand park lighting?"
      />
    );

    const clarenceRadio = screen.getByRole("radio", { name: "Clarence" });
    const clariseRadio = screen.getByRole("radio", { name: "Clarise" });

    // Single tab stop initially on Clarence
    expect(clarenceRadio).toHaveAttribute("tabIndex", "0");
    expect(clariseRadio).toHaveAttribute("tabIndex", "-1");

    clarenceRadio.focus();
    fireEvent.keyDown(clarenceRadio, { key: "ArrowRight" });

    expect(clariseRadio).toHaveAttribute("aria-checked", "true");
    expect(clariseRadio).toHaveAttribute("tabIndex", "0");
    expect(clarenceRadio).toHaveAttribute("tabIndex", "-1");
    expect(clariseRadio).toHaveFocus();

    fireEvent.keyDown(clariseRadio, { key: "ArrowLeft" });
    expect(clarenceRadio).toHaveAttribute("aria-checked", "true");
    expect(clarenceRadio).toHaveAttribute("tabIndex", "0");
    expect(clariseRadio).toHaveAttribute("tabIndex", "-1");
    expect(clarenceRadio).toHaveFocus();
  });

  it("includes recorded mock fixture source_urls for Who Drafted This? in sandbox mode", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(
      <PollClarifierDrawer
        pollId="mock-poll-local-001"
        questionText="Should the city expand [[pedestrian-only zone]] hours along Main Street to prioritize foot safety over curbside parking?"
      />
    );

    fireEvent.click(screen.getByTestId("poll-clarifier-toggle"));
    fireEvent.click(screen.getByRole("button", { name: /Who Drafted This\?/i }));

    await waitFor(() => {
      const card = screen.getByTestId("clarifier-response-card");
      expect(card).toHaveTextContent("https://valerie-stag.sunshade.icu/sources/main-street-corridor");
      expect(card).not.toHaveTextContent(/No external source links are attached/i);
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
