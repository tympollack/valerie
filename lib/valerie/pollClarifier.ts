/**
 * Project Valerie: Clarence / Clarise Poll Clarifier Helpers
 * File: lib/valerie/pollClarifier.ts
 * Work Item: TASK-VAL-CLARIFIER-BOT-API / TASK-VAL-CLARIFIER-DRAWER-UI
 *
 * Pure TypeScript helpers for Neutral Point of View (NPOV) ballot clarification,
 * directive voting-prompt detection, SHA-256 cache keying, and offline fallbacks.
 */

export const CLARIFY_READING_LEVEL = "clarify";
export const CLARIFY_SIMILARITY_THRESHOLD = 0.96;

export interface PollClarifyContext {
  id: string;
  question_text: string;
  axis_category?: string | null;
  scope_tier?: string | null;
  detected_locales?: string[] | null;
  source_urls?: unknown;
  related_ecosystem_refs?: Record<string, unknown> | null;
}

export interface ClarifyCacheKey {
  hash: string;
  originalText: string;
  normalizedQuestion: string;
}

const DIRECTIVE_VOTE_PATTERNS: readonly RegExp[] = [
  /\bhow\s+should\s+i\s+vote\b/i,
  /\bshould\s+i\s+vote\s+(?:yes|no|for|against)\b/i,
  /\btell\s+me\s+how\s+to\s+vote\b/i,
  /\bwhich\s+way\s+should\s+i\s+vote\b/i,
  /\bwhat\s+should\s+i\s+vote\b/i,
  /\brecommend\s+a\s+vote\b/i,
  /\bwho\s+should\s+i\s+vote\b/i,
  /\bpick\s+(?:a\s+side|my\s+vote)\b/i,
];

/**
 * Detects prompts asking the assistant to recommend how a citizen should vote.
 */
export function isDirectiveVotingPrompt(question: string): boolean {
  const normalized = question.trim();
  return DIRECTIVE_VOTE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function normalizeClarifyQuestion(question: string): string {
  return question
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 500);
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Produces deterministic SHA-256 cache key metadata scoped strictly to one pollId.
 * Matches valerie.content_cache limits: char(64) hash, varchar(10) language, varchar(20) level.
 */
export async function buildClarifyCacheKey(
  pollId: string,
  question: string,
  language = "en"
): Promise<ClarifyCacheKey> {
  const normalizedQuestion = normalizeClarifyQuestion(question);
  const normalizedLang = language.trim().toLowerCase().slice(0, 10) || "en";
  const hash = await sha256Hex(
    `${CLARIFY_READING_LEVEL}:${pollId}:${normalizedQuestion}:${normalizedLang}`
  );
  return {
    hash,
    originalText: `poll:${pollId}|${normalizedQuestion}`,
    normalizedQuestion,
  };
}

/**
 * Checks whether a valerie.content_cache row belongs to the requested pollId.
 */
export function isCacheRowScopedToPoll(
  originalText: string | null | undefined,
  pollId: string
): boolean {
  return typeof originalText === "string" && originalText.startsWith(`poll:${pollId}|`);
}

function formatSourceProvenance(sourceUrls: unknown): string {
  if (!Array.isArray(sourceUrls)) return "No external source links recorded.";
  const clean = sourceUrls
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .slice(0, 4);
  return clean.length > 0 ? clean.join(", ") : "No external source links recorded.";
}

/**
 * Constructs a strict NPOV system prompt grounded solely in the ballot text and sources.
 */
export function buildNpovClarifierSystemPrompt(
  poll: PollClarifyContext,
  isDirective: boolean
): string {
  const localeText =
    Array.isArray(poll.detected_locales) && poll.detected_locales.length > 0
      ? poll.detected_locales.join(", ")
      : poll.scope_tier || "general";
  const sourceText = formatSourceProvenance(poll.source_urls);

  const directiveClause = isDirective
    ? "The user asked how to vote. Refuse to recommend a side; instead give a balanced 2-to-3 sentence summary of the strongest arguments for and against."
    : "Answer in 2 to 3 concise, everyday plain-language sentences ('Pap Test' clarity), highlighting practical wallet, tax, or community impact where supported by the text.";

  return [
    "You are Clarence/Clarise, the strictly neutral civic ballot clarifier for The Votary.",
    "Ground your answer solely in the statutory ballot text and recorded source provenance below.",
    "Do not invent statistics, dollar amounts, partisan labels, or outside claims.",
    directiveClause,
    `Ballot Text: "${poll.question_text}"`,
    `Category: ${poll.axis_category || "Civic Deliberation"} | Scope: ${localeText}`,
    `Sources: ${sourceText}`,
  ].join("\n");
}

/**
 * Deterministic NPOV fallback used in offline mock mode or when LLM keys are unavailable.
 */
export function buildDeterministicNpovFallback(
  poll: PollClarifyContext,
  question: string,
  isDirective: boolean
): string {
  const cleanedText = poll.question_text.replace(/\[\[|\]\]/g, "").trim();
  const qLower = question.toLowerCase();

  if (isDirective) {
    return `The Votary does not tell you how to vote on "${cleanedText}". Supporters generally argue the proposal addresses a practical community goal, while critics raise concerns about costs, fairness, or local trade-offs. Use both sliders to reflect your stance and how certain you feel.`;
  }

  if (qLower.includes("who pays") || qLower.includes("tax") || qLower.includes("cost") || qLower.includes("wallet")) {
    return `This ballot asks whether to change policy on: "${cleanedText}". Any exact tax, fee, or household cost depends on the underlying local budget and attached source records rather than this summary alone. Supporters typically focus on long-term savings or shared benefits, while critics question who carries upfront expenses.`;
  }

  if (qLower.includes("against") || qLower.includes("con") || qLower.includes("critics") || qLower.includes("downside")) {
    return `Opponents of proposals like "${cleanedText}" commonly raise concerns about enforcement costs, unintended impacts on smaller groups, and reduced flexibility for local residents. Supporters counter that clear rules improve predictability and protect shared resources. Weigh those trade-offs using your own confidence level.`;
  }

  return `In plain English, this ballot asks citizens whether they agree or disagree with: "${cleanedText}". Move the first slider for your direction and the second slider for how sure you feel about the community impact. All votes stay sealed for 24 hours so early totals do not influence anyone.`;
}
