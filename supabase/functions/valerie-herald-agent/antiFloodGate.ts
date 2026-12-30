/**
 * Project Valerie: Herald Anti-"Flood the Zone" Material Consequence Gate
 * File: supabase/functions/valerie-herald-agent/antiFloodGate.ts
 *
 * Pure TypeScript module (zero Deno-URL imports) so both Supabase Edge Functions
 * and Vitest suites can import and verify it directly.
 *
 * Scores breaking news on:
 * - material_consequence_score (0.0–1.0): concrete budget, tax, utility, housing,
 *   healthcare, infrastructure, regulatory, or statutory impact.
 * - wedge_bait_score (0.0–1.0): performative outrage, culture-war distraction,
 *   celebrity feuds, or viral partisan drama.
 *
 * Stories with wedge_bait_score > 0.70 AND material_consequence_score < 0.30
 * are discarded prior to clustering and publication.
 */

export const ANTI_FLOOD_WEDGE_THRESHOLD = 0.70;
export const ANTI_FLOOD_MATERIAL_MIN = 0.30;

export interface AntiFloodAssessment {
  material_consequence_score: number;
  wedge_bait_score: number;
  is_wedge_bait: boolean;
  reason: string;
}

const MATERIAL_CONSEQUENCE_MARKERS = [
  "budget",
  "tax",
  "taxpayers",
  "tariff",
  "zoning",
  "water",
  "transit",
  "grid",
  "utility",
  "utilities",
  "healthcare",
  "hospital",
  "clinic",
  "housing",
  "rent",
  "wage",
  "salary",
  "workers",
  "environment",
  "emissions",
  "osha",
  "epa",
  "fda",
  "nhtsa",
  "statute",
  "statutory",
  "legislation",
  "lawmakers",
  "policy",
  "agency",
  "court",
  "ruling",
  "municipal",
  "infrastructure",
  "bridge",
  "highway",
  "school funding",
  "schools",
  "police",
  "safety",
  "pipeline",
  "ordinance",
  "regulation",
  "regulatory",
  "permit",
  "congress",
  "bill",
  "appropriation",
  "interest rate",
  "inflation",
  "property",
  "electricity",
  "benefits",
  "disability",
  "medicaid",
  "medicare",
  "social security",
  "payments",
  "funding",
  "pension",
  "subsidy",
  "rates",
  "fees",
  "grants",
  "aid",
  "consumers",
  "residents",
];

const IMMATERIAL_DRAMA_MARKERS = [
  "celebrity",
  "actor",
  "singer",
  "influencer",
  "gossip",
  "meme",
  "twitter",
  "clapback",
  "culture war",
  "viral feud",
  "roast",
  "roasted",
  "snub",
  "meltdown",
  "drama",
  "woke",
  "boycott",
];

const WEDGE_BAIT_MARKERS = [
  "slams",
  "destroys",
  "woke",
  "boycott",
  "celebrity",
  "viral feud",
  "cancels",
  "cancelled",
  "culture war",
  "outrage",
  "clapback",
  "melted down",
  "meltdown",
  "scandal",
  "drama",
  "roasted",
  "humiliated",
  "feud",
  "trolls",
  "backlash",
  "twitter",
  "meme",
  "gossip",
  "snub",
  "viral",
];

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countMarkerHits(text: string, markers: readonly string[]): string[] {
  const hits: string[] = [];
  for (const marker of markers) {
    const pattern = new RegExp(`\\b${escapeRegExp(marker)}\\b`, "i");
    if (pattern.test(text)) {
      hits.push(marker);
    }
  }
  return hits;
}

export function isWedgeBaitScores(
  materialConsequenceScore: number,
  wedgeBaitScore: number
): boolean {
  return (
    wedgeBaitScore > ANTI_FLOOD_WEDGE_THRESHOLD &&
    materialConsequenceScore < ANTI_FLOOD_MATERIAL_MIN
  );
}

/**
 * Deterministic heuristic fallback scorer used offline or when the OpenAI call fails.
 */
export function evaluateAntiFloodHeuristic(
  headline: string,
  summary: string
): AntiFloodAssessment {
  const combined = `${headline} ${summary}`.trim();
  const materialHits = countMarkerHits(combined, MATERIAL_CONSEQUENCE_MARKERS);
  const wedgeHits = countMarkerHits(combined, WEDGE_BAIT_MARKERS);
  const immaterialHits = countMarkerHits(combined, IMMATERIAL_DRAMA_MARKERS);

  // Treat lack of keyword evidence as unknown (0.50), not low impact.
  // Require positive evidence of purely immaterial drama before auto-discarding.
  let materialScore: number;
  if (materialHits.length > 0) {
    materialScore = clampUnit(0.4 + Math.min(0.6, materialHits.length * 0.15));
  } else if (immaterialHits.length >= 2) {
    materialScore = 0.15;
  } else {
    materialScore = 0.5;
  }

  const wedgeScore = clampUnit(
    wedgeHits.length === 0 ? 0.08 : 0.25 + Math.min(0.75, wedgeHits.length * 0.25)
  );
  const isWedgeBait = isWedgeBaitScores(materialScore, wedgeScore);

  const reason = isWedgeBait
    ? `Discarded as wedge bait (wedge=${wedgeScore.toFixed(2)} > ${ANTI_FLOOD_WEDGE_THRESHOLD.toFixed(2)}, material=${materialScore.toFixed(2)} < ${ANTI_FLOOD_MATERIAL_MIN.toFixed(2)}; markers: ${wedgeHits.join(", ")})`
    : `Passed Anti-Flood gate (material=${materialScore.toFixed(2)}, wedge=${wedgeScore.toFixed(2)})`;

  return {
    material_consequence_score: Number(materialScore.toFixed(3)),
    wedge_bait_score: Number(wedgeScore.toFixed(3)),
    is_wedge_bait: isWedgeBait,
    reason,
  };
}

/**
 * Evaluates a breaking story via OpenAI gpt-4o-mini when an API key is provided,
 * falling back deterministically to the heuristic scorer on failure or offline mode.
 */
export async function evaluateAntiFloodGate(
  headline: string,
  summary: string,
  openaiApiKey?: string
): Promise<AntiFloodAssessment> {
  if (openaiApiKey) {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.0,
          messages: [
            {
              role: "system",
              content:
                'You are the Anti-"Flood the Zone" gate for Project Valerie. Score the story on two axes from 0.0 to 1.0: "material_consequence_score" (concrete impact on taxes, budgets, utilities, housing, healthcare, infrastructure, wages, safety, or statutory law) and "wedge_bait_score" (outrage bait, celebrity/culture-war distraction, performative partisan feuds). Return ONLY a JSON object: {"material_consequence_score": <0..1>, "wedge_bait_score": <0..1>, "reason": "<concise>"}.',
            },
            {
              role: "user",
              content: `Headline: "${headline}"\nSummary: "${summary}"`,
            },
          ],
        }),
      });

      if (resp.ok) {
        const json = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content?.trim() || "{}";
        const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
        const parsed = JSON.parse(cleaned) as {
          material_consequence_score?: unknown;
          wedge_bait_score?: unknown;
          reason?: unknown;
        };

        if (
          typeof parsed.material_consequence_score === "number" &&
          Number.isFinite(parsed.material_consequence_score) &&
          typeof parsed.wedge_bait_score === "number" &&
          Number.isFinite(parsed.wedge_bait_score)
        ) {
          const rawMaterialScore = clampUnit(parsed.material_consequence_score);
          const rawWedgeScore = clampUnit(parsed.wedge_bait_score);
          const isWedgeBait = isWedgeBaitScores(rawMaterialScore, rawWedgeScore);
          const materialScore = Number(rawMaterialScore.toFixed(3));
          const wedgeScore = Number(rawWedgeScore.toFixed(3));
          const reason =
            typeof parsed.reason === "string" && parsed.reason.trim()
              ? parsed.reason.trim()
              : isWedgeBait
                ? "Discarded as culture-war wedge bait with low material consequence."
                : "Passed Anti-Flood material consequence gate.";

          return {
            material_consequence_score: materialScore,
            wedge_bait_score: wedgeScore,
            is_wedge_bait: isWedgeBait,
            reason,
          };
        }
      }
    } catch {
      // Fall back to deterministic heuristic scorer
    }
  }

  return evaluateAntiFloodHeuristic(headline, summary);
}
