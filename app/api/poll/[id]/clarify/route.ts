/**
 * Project Valerie: Clarence / Clarise Ballot Clarifier API Route
 * File: app/api/poll/[id]/clarify/route.ts
 * Work Item: TASK-VAL-CLARIFIER-BOT-API / TASK-VAL-CLARIFY-API
 *
 * Answers voter questions about ballot text in concise plain language (strict NPOV)
 * using either the Clarence (mechanics/wallet) or Clarise (statutory/trade-offs) persona,
 * backed by SHA-256 exact lookup and model-embedding pgvector semantic matching (>= 0.96)
 * in valerie.content_cache scoped strictly to [pollId, persona], with async persistence via after().
 */

import { after, NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { formatVectorForPg, generateEmbeddingWithMeta } from "@/lib/ai/embedding";
import {
  CLARIFY_SIMILARITY_THRESHOLD,
  buildClarifyCacheKey,
  buildDeterministicNpovFallback,
  buildNpovClarifierSystemPrompt,
  buildSemanticOriginalText,
  extractClarifyClientIp,
  isClarifyRequestAllowed,
  isDirectiveVotingPrompt,
  isSemanticCacheRowScopedToPoll,
  isSuspiciousPromptInjection,
  normalizeClarifierPersona,
  type PollClarifyContext,
} from "@/lib/valerie/pollClarifier";

type ValerieSupabaseClient = Awaited<ReturnType<typeof createClient>>;

interface SemanticMatchRow {
  id: string;
  cached_translation: string;
  similarity: number;
}

interface CacheScopeRow {
  id: string;
  original_text: string | null;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface OpenAIResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface PersistClarifierCacheParams {
  hash: string;
  originalText: string;
  language: string;
  readingLevel: string;
  answer: string;
  embedding: number[] | null;
}

async function persistClarifierCache(
  supabase: ValerieSupabaseClient,
  params: PersistClarifierCacheParams
): Promise<void> {
  try {
    const { error } = await supabase
      .schema("valerie")
      .from("content_cache")
      .upsert(
        {
          original_text_hash: params.hash,
          original_text: params.originalText,
          target_language: params.language,
          target_reading_level: params.readingLevel,
          cached_translation: params.answer,
          embedding: params.embedding ? formatVectorForPg(params.embedding) : null,
        },
        { onConflict: "original_text_hash,target_language,target_reading_level" }
      );

    if (error) {
      console.warn("[PollClarifier] Cache write error:", error.message);
    }
  } catch (err) {
    console.warn("[PollClarifier] Failed to persist clarifier answer:", err);
  }
}

function schedulePersistClarifierCache(
  supabase: ValerieSupabaseClient,
  params: PersistClarifierCacheParams
): void {
  try {
    after(async () => {
      await persistClarifierCache(supabase, params);
    });
  } catch {
    // Fallback outside Next.js request scope (e.g., direct unit test invocation)
    void persistClarifierCache(supabase, params);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: pollId } = await context.params;
    const cleanPollId = (pollId ?? "").trim();
    if (!cleanPollId || cleanPollId.length > 128) {
      return NextResponse.json({ error: "A valid poll ID is required." }, { status: 400 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 500) {
      return NextResponse.json(
        { error: "The 'question' field is required and must be 500 characters or fewer." },
        { status: 400 }
      );
    }

    const persona = normalizeClarifierPersona(body.persona);
    if (!persona) {
      return NextResponse.json(
        { error: "The 'persona' field must be 'clarence' or 'clarise'." },
        { status: 400 }
      );
    }

    // Per-IP rate limit prior to any DB or paid LLM/embedding calls
    const clientIp = extractClarifyClientIp(req.headers);
    if (!isClarifyRequestAllowed(clientIp)) {
      return NextResponse.json(
        { error: "Too many clarification requests. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const rawLanguage = typeof body.language === "string" ? body.language : "en";
    const language = rawLanguage.trim().toLowerCase().slice(0, 10) || "en";
    const isDirective = isDirectiveVotingPrompt(question);
    const isInjection = isSuspiciousPromptInjection(question);

    // Self-contained zero-network mock mode
    if (process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE === "true") {
      const mockPoll: PollClarifyContext = {
        id: cleanPollId,
        question_text:
          typeof body.questionText === "string" && body.questionText.trim()
            ? body.questionText.trim()
            : "this active civic ballot measure",
        axis_category: "Civic Deliberation",
        scope_tier: "LOCAL",
      };
      return NextResponse.json({
        answer: buildDeterministicNpovFallback(mockPoll, question, isDirective, persona),
        source: "mock",
        cached: false,
        persona,
        isDirectiveRefusal: isDirective,
        pollId: cleanPollId,
      });
    }

    const cacheKey = await buildClarifyCacheKey(cleanPollId, question, language, persona);
    const supabase = await createClient();

    // 1. Validate poll existence AND check exact SHA-256 cache in parallel
    //    (prevents unauthenticated callers from triggering paid embeddings for nonexistent polls)
    const [pollRes, exactRes] = await Promise.all([
      supabase
        .schema("valerie")
        .from("polls")
        .select(
          "id, question_text, axis_category, scope_tier, detected_locales, source_urls, related_ecosystem_refs"
        )
        .eq("id", cleanPollId)
        .maybeSingle(),
      isInjection
        ? Promise.resolve({ data: null, error: null })
        : supabase
            .schema("valerie")
            .from("content_cache")
            .select("cached_translation")
            .eq("original_text_hash", cacheKey.hash)
            .eq("target_language", language)
            .eq("target_reading_level", cacheKey.readingLevel)
            .maybeSingle(),
    ]);

    if (pollRes.error) {
      console.error("[PollClarifier] Failed to load poll:", pollRes.error.message);
      return NextResponse.json(
        { error: "Unable to load ballot context right now." },
        { status: 500 }
      );
    }

    if (!pollRes.data) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }

    if (exactRes.error) {
      console.warn("[PollClarifier] Exact cache lookup error:", exactRes.error.message);
    } else if (exactRes.data?.cached_translation) {
      return NextResponse.json({
        answer: exactRes.data.cached_translation,
        source: "cache-exact",
        cached: true,
        persona,
        isDirectiveRefusal: isDirective,
        pollId: cleanPollId,
      });
    }

    // 2. Semantic embedding cache lookup ONLY when a real OpenAI model embedding is available
    let modelEmbedding: number[] | null = null;
    if (process.env.OPENAI_API_KEY && !isInjection) {
      const embResult = await generateEmbeddingWithMeta(cacheKey.normalizedQuestion);
      if (embResult.isModelEmbedding) {
        modelEmbedding = embResult.embedding;
        const { data: semanticMatches, error: semanticError } = await supabase
          .schema("valerie")
          .rpc("match_semantic_cache", {
            p_embedding: formatVectorForPg(modelEmbedding),
            p_threshold: CLARIFY_SIMILARITY_THRESHOLD,
            p_target_language: language,
            p_target_reading_level: cacheKey.readingLevel,
          });

        if (semanticError) {
          console.warn("[PollClarifier] Semantic cache lookup error:", semanticError.message);
        } else if (Array.isArray(semanticMatches) && semanticMatches.length > 0) {
          const candidates = (semanticMatches as SemanticMatchRow[]).filter(
            (row) => row.id && row.cached_translation && row.similarity >= CLARIFY_SIMILARITY_THRESHOLD
          );
          if (candidates.length > 0) {
            const { data: scopeRows, error: scopeError } = await supabase
              .schema("valerie")
              .from("content_cache")
              .select("id, original_text")
              .in(
                "id",
                candidates.map((row) => row.id)
              );

            if (scopeError) {
              console.warn("[PollClarifier] Semantic scope verification error:", scopeError.message);
            } else if (Array.isArray(scopeRows)) {
              const validIds = new Set(
                (scopeRows as CacheScopeRow[])
                  .filter((row) =>
                    isSemanticCacheRowScopedToPoll(row.original_text, cleanPollId, persona)
                  )
                  .map((row) => row.id)
              );
              const bestMatch = candidates
                .filter((row) => validIds.has(row.id))
                .sort((a, b) => b.similarity - a.similarity)[0];

              if (bestMatch) {
                return NextResponse.json({
                  answer: bestMatch.cached_translation,
                  source: "cache-semantic",
                  cached: true,
                  similarity: bestMatch.similarity,
                  persona,
                  isDirectiveRefusal: isDirective,
                  pollId: cleanPollId,
                });
              }
            }
          }
        }
      }
    }

    const pollContext = pollRes.data as PollClarifyContext;
    const systemPrompt = buildNpovClarifierSystemPrompt(pollContext, isDirective, persona);

    let answer: string | null = null;
    let source: "gemini" | "openai" | "fallback" = "fallback";

    // 3a. Primary LLM: Gemini (systemInstruction strictly isolated from untrusted user question)
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: systemPrompt }],
              },
              contents: [
                {
                  role: "user",
                  parts: [{ text: question }],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 220,
              },
            }),
          }
        );

        if (res.ok) {
          const data = (await res.json()) as GeminiResponse;
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            answer = text;
            source = "gemini";
          }
        }
      } catch (err) {
        console.warn("[PollClarifier] Gemini request failed:", err);
      }
    }

    // 3b. Secondary LLM: OpenAI
    const openAIKey = process.env.OPENAI_API_KEY;
    if (!answer && openAIKey) {
      try {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            temperature: 0.2,
            max_tokens: 220,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: question },
            ],
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as OpenAIResponse;
          const text = data.choices?.[0]?.message?.content?.trim();
          if (text) {
            answer = text;
            source = "openai";
          }
        }
      } catch (err) {
        console.warn("[PollClarifier] OpenAI request failed:", err);
      }
    }

    // 3c. Strictly grounded deterministic fallback
    if (!answer) {
      answer = buildDeterministicNpovFallback(pollContext, question, isDirective, persona);
      source = "fallback";
    }

    // 4. Asynchronously persist only real LLM answers from non-injection prompts via after()
    if (source !== "fallback" && !isInjection) {
      schedulePersistClarifierCache(supabase, {
        hash: cacheKey.hash,
        originalText: modelEmbedding
          ? buildSemanticOriginalText(cleanPollId, cacheKey.normalizedQuestion, persona)
          : cacheKey.originalText,
        language,
        readingLevel: cacheKey.readingLevel,
        answer,
        embedding: modelEmbedding,
      });
    }

    return NextResponse.json({
      answer,
      source,
      cached: false,
      persona,
      isDirectiveRefusal: isDirective,
      pollId: cleanPollId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
