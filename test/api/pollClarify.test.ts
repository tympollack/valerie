import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/poll/[id]/clarify/route";

const mockMaybeSingleCache = vi.fn();
const mockMaybeSinglePoll = vi.fn();
const mockScopeIn = vi.fn();
const mockUpsert = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    schema: () => ({
      from: (table: string) => {
        if (table === "content_cache") {
          return {
            select: (cols: string) => {
              if (cols === "id, original_text") {
                return { in: mockScopeIn };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      maybeSingle: mockMaybeSingleCache,
                    }),
                  }),
                }),
              };
            },
            upsert: mockUpsert,
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: mockMaybeSinglePoll,
            }),
          }),
        };
      },
      rpc: mockRpc,
    }),
  })),
}));

function makeRequest(pollId: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000/api/poll/${pollId}/clarify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/poll/[id]/clarify (TASK-VAL-CLARIFIER-BOT-API)", () => {
  const originalMock = process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
  const originalGemini = process.env.GEMINI_API_KEY;
  const originalGoogle = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const originalOpenAI = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    mockMaybeSingleCache.mockResolvedValue({ data: null, error: null });
    mockMaybeSinglePoll.mockResolvedValue({
      data: {
        id: "poll-123",
        question_text: "Should the city expand pedestrian-only hours on Main Street?",
        axis_category: "REALPOLITIK",
        scope_tier: "LOCAL",
        detected_locales: ["US-OH"],
        source_urls: ["https://valerie-stag.sunshade.icu/sources/main-st"],
      },
      error: null,
    });
    mockRpc.mockResolvedValue({ data: [], error: null });
    mockScopeIn.mockResolvedValue({ data: [], error: null });
    mockUpsert.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalMock === undefined) delete process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE;
    else process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = originalMock;
    if (originalGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGemini;
    if (originalGoogle === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGoogle;
    if (originalOpenAI === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalOpenAI;
  });

  it("returns 400 for missing or overly long questions", async () => {
    const emptyRes = await POST(makeRequest("poll-123", { question: "   " }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    expect(emptyRes.status).toBe(400);

    const longRes = await POST(makeRequest("poll-123", { question: "a".repeat(501) }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    expect(longRes.status).toBe(400);
  });

  it("returns 404 when the requested poll does not exist", async () => {
    mockMaybeSinglePoll.mockResolvedValueOnce({ data: null, error: null });

    const res = await POST(makeRequest("missing-poll", { question: "Who pays for this?" }), {
      params: Promise.resolve({ id: "missing-poll" }),
    });
    expect(res.status).toBe(404);
  });

  it("serves exact SHA-256 cache hits immediately without calling the poll table or LLMs", async () => {
    mockMaybeSingleCache.mockResolvedValueOnce({
      data: { cached_translation: "Cached plain-language summary." },
      error: null,
    });

    const res = await POST(makeRequest("poll-123", { question: "Explain this in plain English" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    const data = (await res.json()) as { answer: string; source: string; cached: boolean };

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      answer: "Cached plain-language summary.",
      source: "cache-exact",
      cached: true,
    });
    expect(mockMaybeSinglePoll).not.toHaveBeenCalled();
  });

  it("accepts semantic cache hits (>= 0.96) strictly when scoped to the same pollId", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { id: "row-other-poll", cached_translation: "Wrong poll answer", similarity: 0.99 },
        { id: "row-same-poll", cached_translation: "Right poll answer", similarity: 0.97 },
      ],
      error: null,
    });
    mockScopeIn.mockResolvedValueOnce({
      data: [
        { id: "row-other-poll", original_text: "poll:poll-999|who pays?" },
        { id: "row-same-poll", original_text: "poll:poll-123|who funds this?" },
      ],
      error: null,
    });

    const res = await POST(makeRequest("poll-123", { question: "Who pays for this?" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    const data = (await res.json()) as { answer: string; source: string; cached: boolean };

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      answer: "Right poll answer",
      source: "cache-semantic",
      cached: true,
    });
  });

  it("rejects semantic matches belonging solely to another poll", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ id: "row-other", cached_translation: "Wrong poll answer", similarity: 0.99 }],
      error: null,
    });
    mockScopeIn.mockResolvedValueOnce({
      data: [{ id: "row-other", original_text: "poll:poll-999|who pays?" }],
      error: null,
    });

    const res = await POST(makeRequest("poll-123", { question: "Who pays for this?" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    const data = (await res.json()) as { answer: string; source: string; cached: boolean };

    expect(res.status).toBe(200);
    expect(data.cached).toBe(false);
    expect(data.answer).not.toBe("Wrong poll answer");
    expect(mockMaybeSinglePoll).toHaveBeenCalled();
  });

  it("refuses directive voting prompts with a balanced NPOV summary", async () => {
    const res = await POST(makeRequest("poll-123", { question: "How should I vote on this?" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    const data = (await res.json()) as { answer: string; isDirectiveRefusal: boolean };

    expect(res.status).toBe(200);
    expect(data.isDirectiveRefusal).toBe(true);
    expect(data.answer).toMatch(/does not tell you how to vote/i);
    expect(data.answer).toMatch(/Supporters/i);
    expect(data.answer).toMatch(/critics/i);
  });

  it("uses Gemini when GEMINI_API_KEY is configured and persists response to content_cache", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: "Neutral Gemini explanation grounded in Main Street ballot text." }],
              },
            },
          ],
        }),
      })
    );

    const res = await POST(makeRequest("poll-123", { question: "Explain this in plain English" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    const data = (await res.json()) as { answer: string; source: string; cached: boolean };

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      answer: "Neutral Gemini explanation grounded in Main Street ballot text.",
      source: "gemini",
      cached: false,
    });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        target_reading_level: "clarify",
        target_language: "en",
        cached_translation: "Neutral Gemini explanation grounded in Main Street ballot text.",
      }),
      expect.anything()
    );
  });

  it("returns zero-network mock response when NEXT_PUBLIC_VALERIE_MOCK_MODE=true", async () => {
    process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE = "true";

    const res = await POST(
      makeRequest("mock-poll-001", {
        question: "Who pays for this?",
        questionText: "Should the city widen bike lanes?",
      }),
      { params: Promise.resolve({ id: "mock-poll-001" }) }
    );
    const data = (await res.json()) as { source: string; cached: boolean; answer: string };

    expect(res.status).toBe(200);
    expect(data.source).toBe("mock");
    expect(data.cached).toBe(false);
    expect(mockMaybeSingleCache).not.toHaveBeenCalled();
  });

  it("returns 500 when Supabase poll query errors", async () => {
    mockMaybeSinglePoll.mockResolvedValueOnce({ data: null, error: { message: "DB unavailable" } });

    const res = await POST(makeRequest("poll-123", { question: "Explain this" }), {
      params: Promise.resolve({ id: "poll-123" }),
    });
    expect(res.status).toBe(500);
  });
});
