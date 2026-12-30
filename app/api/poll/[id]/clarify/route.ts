/**
 * Project Valerie: Clarence / Clarise Ballot Clarifier API Route
 * File: app/api/poll/[id]/clarify/route.ts
 * Work Item: TASK-VAL-CLARIFIER-BOT-API
 *
 * Answers voter questions about ballot text in concise plain language (strict NPOV),
 * backed by SHA-256 exact lookup and pgvector semantic matching (>= 0.96) in
 * valerie.content_cache scoped strictly to the requested pollId.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { formatVectorForPg, generateEmbedding } from "@/lib/ai/embedding";
import {
  CLARIFY_READING_LEVEL,
  CLARIFY_SIMILARITY_THRESHOLD,
  buildClarifyCacheKey,
  buildDeterministicNpovFallback,
  buildNpovClarifierSystemPrompt,
  isCacheRowScopedToPoll,
  isDirectiveVotingPrompt,
  type PollClarifyContext,
} from "@/lib/valerie/pollClarifier";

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

async function persistClarifierCache(params: {
  hash: string;
  originalText: string;
  language: string;
  answer: string;
  embedding: number[];
}): Promise<void> {
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .schema("valerie")
      .from("content_cache")
      .upsert(
        {
          original_text_hash: params.hash,
          original_text: params.originalText,
          target_language: params.language,
          target_reading_level: CLARIFY_READING_LEVEL,
          cached_translation: params.answer,
          embedding: formatVectorForPg(params.embedding),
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

    const rawLanguage = typeof body.language === "string" ? body.language : "en";
    const language = rawLanguage.trim().toLowerCase().slice(0, 10) || "en";
    const isDirective = isDirectiveVotingPrompt(question);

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
        answer: buildDeterministicNpovFallback(mockPoll, question, isDirective),
        source: "mock",
        cached: false,
        isDirectiveRefusal: isDirective,
        pollId: cleanPollId,
      });
    }

    const cacheKey = await buildClarifyCacheKey(cleanPollId, question, language);
    const supabase = await createClient();

    // 1. Exact SHA-256 cache lookup in valerie.content_cache
    const { data: exactHit, error: exactError } = await supabase
      .schema("valerie")
      .from("content_cache")
      .select("cached_translation")
      .eq("original_text_hash", cacheKey.hash)
      .eq("target_language", language)
      .eq("target_reading_level", CLARIFY_READING_LEVEL)
      .maybeSingle();

    if (exactError) {
      console.warn("[PollClarifier] Exact cache lookup error:", exactError.message);
    } else if (exactHit?.cached_translation) {
      return NextResponse.json({
        answer: exactHit.cached_translation,
        source: "cache-exact",
        cached: true,
        isDirectiveRefusal: isDirective,
        pollId: cleanPollId,
      });
    }

    // 2. Semantic embedding cache lookup (>= 0.96 cosine similarity, strictly same pollId)
    const embedding = await generateEmbedding(cacheKey.normalizedQuestion);
    const { data: semanticMatches, error: semanticError } = await supabase
      .schema("valerie")
      .rpc("match_semantic_cache", {
        p_embedding: formatVectorForPg(embedding),
        p_threshold: CLARIFY_SIMILARITY_THRESHOLD,
        p_target_language: language,
        p_target_reading_level: CLARIFY_READING_LEVEL,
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
              .filter((row) => isCacheRowScopedToPoll(row.original_text, cleanPollId))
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
              isDirectiveRefusal: isDirective,
              pollId: cleanPollId,
            });
          }
        }
      }
    }

    // 3. Fetch poll ground truth
    const { data: poll, error: pollError } = await supabase
      .schema("valerie")
      .from("polls")
      .select(
        "id, question_text, axis_category, scope_tier, detected_locales, source_urls, related_ecosystem_refs"
      )
      .eq("id", cleanPollId)
      .maybeSingle();

    if (pollError) {
      console.error("[PollClarifier] Failed to load poll:", pollError.message);
      return NextResponse.json(
        { error: "Unable to load ballot context right now." },
        { status: 500 }
      );
    }

    if (!poll) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }

    const pollContext = poll as PollClarifyContext;
    const systemPrompt = buildNpovClarifierSystemPrompt(pollContext, isDirective);

    let answer: string | null = null;
    let source: "gemini" | "openai" | "fallback" = "fallback";

    // 4a. Primary LLM: Gemini
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: `${systemPrompt}\n\nVoter question: "${question}"` }],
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

    // 4b. Secondary LLM: OpenAI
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

    // 4c. Deterministic NPOV fallback
    if (!answer) {
      answer = buildDeterministicNpovFallback(pollContext, question, isDirective);
      source = "fallback";
    }

    // 5. Asynchronously persist response to valerie.content_cache (non-blocking)
    void persistClarifierCache({
      hash: cacheKey.hash,
      originalText: cacheKey.originalText,
      language,
      answer,
      embedding,
    });

    return NextResponse.json({
      answer,
      source,
      cached: false,
      isDirectiveRefusal: isDirective,
      pollId: cleanPollId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
