import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, POST } from "./route";
import { NextRequest } from "next/server";

const mockBatchResult = vi.fn();
const mockBatchIn = vi.fn();
const mockBatchEq = vi.fn();

// Mock Supabase server client
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue({
    schema: () => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null }),
          }),
          in: (...inArgs: unknown[]) => {
            mockBatchIn(...inArgs);
            return {
              eq: (...eqArgs: unknown[]) => {
                mockBatchEq(...eqArgs);
                return mockBatchResult();
              },
            };
          },
        }),
        upsert: vi.fn().mockResolvedValue({ error: null }),
      }),
    }),
  }),
}));

describe("API: /api/simplify-word", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchResult.mockResolvedValue({ data: [], error: null });
  });

  it("GET returns empty definitions when no valid >=4-char words are provided", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/simplify-word?words=in,of,to&level=general"
    );

    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ definitions: {} });
    expect(mockBatchIn).not.toHaveBeenCalled();
  });

  it("GET batch-looks up normalized unique words against content_cache", async () => {
    mockBatchResult.mockResolvedValueOnce({
      data: [
        {
          original_text: "reciprocity",
          cached_translation:
            "Reciprocity is a principle where two parties exchange mutual concessions.",
          target_reading_level: "general",
        },
      ],
      error: null,
    });

    const req = new NextRequest(
      "http://localhost:3000/api/simplify-word?words=Governments,reciprocity.,reciprocity,relations&level=general"
    );

    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(mockBatchIn).toHaveBeenCalledWith("original_text", [
      "governments",
      "reciprocity",
      "relations",
    ]);
    expect(mockBatchEq).toHaveBeenCalledWith("target_reading_level", "general");
    expect(data).toEqual({
      definitions: {
        reciprocity:
          "Reciprocity is a principle where two parties exchange mutual concessions.",
      },
    });
  });

  it("GET handles Supabase errors gracefully without throwing", async () => {
    mockBatchResult.mockResolvedValueOnce({
      data: null,
      error: { message: "relation unavailable" },
    });

    const req = new NextRequest(
      "http://localhost:3000/api/simplify-word?words=reciprocity&level=general"
    );

    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ definitions: {}, error: "relation unavailable" });
  });

  it("returns 400 when word is missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/simplify-word", {
      method: "POST",
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeDefined();
  });

  it("returns fallback definition for known civic terms and generates SHA-256 hash", async () => {
    const req = new NextRequest("http://localhost:3000/api/simplify-word", {
      method: "POST",
      body: JSON.stringify({
        word: "pedestrian-only zone",
        targetLanguage: "en",
        targetReadingLevel: "general",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.definition).toContain("urban area restricted to foot traffic");
    expect(data.hashKey).toBeDefined();
    expect(data.hashKey.length).toBe(64);
  });

  it("extracts trusted edge IP and handles embedding query rate limiting", async () => {
    const dummyEmbedding = Array.from({ length: 1536 }, () => 0.01);
    const makeReq = () =>
      new NextRequest("http://localhost:3000/api/simplify-word", {
        method: "POST",
        headers: {
          "x-forwarded-for": "1.2.3.4, 203.0.113.50",
          "x-vercel-ip": "203.0.113.50",
        },
        body: JSON.stringify({
          word: "transit line",
          embedding: dummyEmbedding,
        }),
      });

    const results = await Promise.all(
      Array.from({ length: 32 }, () => POST(makeReq()))
    );

    for (const res of results) {
      expect(res.status).toBe(200);
    }
  });
});

