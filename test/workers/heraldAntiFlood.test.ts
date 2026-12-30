import { describe, it, expect, vi, afterEach } from "vitest";
import {
  ANTI_FLOOD_WEDGE_THRESHOLD,
  ANTI_FLOOD_MATERIAL_MIN,
  evaluateAntiFloodGate,
  evaluateAntiFloodHeuristic,
  isWedgeBaitScores,
} from "@/supabase/functions/valerie-herald-agent/antiFloodGate";

describe("valerie-herald-agent Anti-Flood the Zone gate (TASK-VAL-HERALD-EDGE-AGENT)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enforces exact strict thresholds (wedge > 0.70 AND material < 0.30)", () => {
    expect(ANTI_FLOOD_WEDGE_THRESHOLD).toBe(0.7);
    expect(ANTI_FLOOD_MATERIAL_MIN).toBe(0.3);

    expect(isWedgeBaitScores(0.29, 0.71)).toBe(true);
    expect(isWedgeBaitScores(0.3, 0.9)).toBe(false);
    expect(isWedgeBaitScores(0.1, 0.7)).toBe(false);
    expect(isWedgeBaitScores(0.85, 0.85)).toBe(false);
  });

  it("discards culture-war outrage bait with low material consequence", async () => {
    const res = await evaluateAntiFloodGate(
      "Celebrity Slams Woke Boycott in Viral Feud Outrage",
      "Online meltdown sparks culture war drama and clapback scandal."
    );

    expect(res.is_wedge_bait).toBe(true);
    expect(res.wedge_bait_score).toBeGreaterThan(0.7);
    expect(res.material_consequence_score).toBeLessThan(0.3);
    expect(res.reason).toContain("wedge bait");
  });

  it("passes material civic and regulatory stories even with contentious framing", async () => {
    const res = await evaluateAntiFloodGate(
      "Lawmaker Slams Municipal Water Budget and Zoning Ordinance",
      "The statutory bill impacts utility rates, infrastructure safety, and property tax permits."
    );

    expect(res.is_wedge_bait).toBe(false);
    expect(res.material_consequence_score).toBeGreaterThanOrEqual(0.3);

    const disabilityStory = await evaluateAntiFloodGate(
      "Viral backlash after lawmakers slash disability benefits",
      "Monthly payments will decrease for thousands of residents."
    );
    expect(disabilityStory.is_wedge_bait).toBe(false);
    expect(disabilityStory.material_consequence_score).toBeGreaterThanOrEqual(0.3);
  });

  it("uses OpenAI JSON scoring when openaiApiKey is supplied and clamps out-of-range scores", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                '{"material_consequence_score": 0.15, "wedge_bait_score": 1.25, "reason": "Pure performative feud"}',
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await evaluateAntiFloodGate(
      "Outrage headline",
      "Viral feud summary",
      "test-openai-key"
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.wedge_bait_score).toBe(1);
    expect(res.material_consequence_score).toBe(0.15);
    expect(res.is_wedge_bait).toBe(true);
    expect(res.reason).toBe("Pure performative feud");
  });

  it("evaluates strict cutoffs before rounding OpenAI scores to 3 decimals", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  '{"material_consequence_score": 0.2996, "wedge_bait_score": 0.7004, "reason": "Borderline wedge bait"}',
              },
            },
          ],
        }),
      })
    );

    const res = await evaluateAntiFloodGate(
      "Borderline outrage headline",
      "Borderline feud summary",
      "test-openai-key"
    );

    expect(res.is_wedge_bait).toBe(true);
    expect(res.wedge_bait_score).toBe(0.7);
    expect(res.material_consequence_score).toBe(0.3);
  });

  it("falls back deterministically when OpenAI returns malformed JSON or throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "not-valid-json" } }],
        }),
      })
    );

    const fallback = evaluateAntiFloodHeuristic(
      "City approves bridge repair budget and transit safety grant",
      "Infrastructure funding ordinance updates municipal appropriations."
    );
    const res = await evaluateAntiFloodGate(
      "City approves bridge repair budget and transit safety grant",
      "Infrastructure funding ordinance updates municipal appropriations.",
      "test-openai-key"
    );

    expect(res).toEqual(fallback);
    expect(res.is_wedge_bait).toBe(false);
  });
});
