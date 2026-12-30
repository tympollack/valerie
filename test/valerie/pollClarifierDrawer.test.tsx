import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PollClarifierDrawer } from "@/components/valerie/PollClarifierDrawer";

describe("PollClarifierDrawer (TASK-VAL-CLARIFIER-DRAWER-UI)", () => {
  const originalMock = process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalMock === undefined) delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    else process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = originalMock;
  });

  it("toggles cleanly with accessible aria-expanded state and renders 3 starter chips", () => {
    render(
      <PollClarifierDrawer
        pollId="poll-ui-1"
        questionText="Should the city expand pedestrian-only hours on Main Street?"
      />
    );

    const toggle = screen.getByRole("button", { name: /Ask a Question About This Ballot/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveClass("min-h-[44px]");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    expect(screen.getByRole("button", { name: "Explain this in plain English" })).toHaveClass("min-h-[44px]");
    expect(screen.getByRole("button", { name: "Who pays for this?" })).toHaveClass("min-h-[44px]");
    expect(screen.getByRole("button", { name: "What are the main arguments against it?" })).toHaveClass("min-h-[44px]");
  });

  it("calls /api/poll/[id]/clarify on starter chip click and renders response", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: "Funding comes from existing municipal maintenance funds.",
        source: "cache-semantic",
        cached: true,
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <PollClarifierDrawer
        pollId="poll-ui-2"
        questionText="Should the city repair Main Street sidewalks?"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Ask a Question About This Ballot/i }));
    fireEvent.click(screen.getByRole("button", { name: "Who pays for this?" }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/poll/poll-ui-2/clarify",
        expect.objectContaining({ method: "POST" })
      );
      expect(screen.getByText("Funding comes from existing municipal maintenance funds.")).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: /Ask a Question About This Ballot/i }));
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

  it("opens Hub Advocate Concierge handoff panel without leaking ballot ID or summary in the URL", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: /Ask a Question About This Ballot/i }));
    fireEvent.click(screen.getByRole("button", { name: /Still confused\? Ask your local advocate/i }));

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

    fireEvent.click(screen.getByRole("button", { name: /Ask a Question About This Ballot/i }));
    fireEvent.click(screen.getByRole("button", { name: /Still confused\? Ask your local advocate/i }));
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
});
