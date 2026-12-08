import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildDynamicFewShotPrompt,
  injectFewShotSystemPrompt,
} from "@/lib/ai/fewShotInjector";

// Fallback high-quality neutral civic definitions for instant offline/demo capability
const FALLBACK_DEFINITIONS: Record<string, string> = {
  "pedestrian-only zone":
    "An urban area restricted to foot traffic where motorized vehicles are prohibited or strictly limited, aimed at improving safety, air quality, and local foot commerce.",
  "congestion pricing":
    "A fee charged to motorists entering busy downtown zones during peak traffic hours to reduce traffic gridlock and fund public transit systems.",
  "likert scale":
    "A psychometric rating scale used in questionnaires to measure participants' level of agreement or disagreement with a given statement across balanced symmetric points.",
  "commit-and-reveal period":
    "A cryptographic voting mechanism where responses are sealed and concealed during the initial voting window to eliminate herd mentality and bandwagon bias before being publicly tallied.",
  "commit-and-reveal":
    "A two-phase protocol where votes are submitted in secret and locked until a predetermined timestamp, ensuring voters make independent decisions without being swayed by early tallies.",
  "community sentiment":
    "The collective balance of public opinion, attitudes, and emotional stance held by a group or constituency regarding a specific policy or civic issue.",
  "bivariate scoring":
    "A dual-axis measurement system that evaluates two distinct variables simultaneously—such as categorical stance (-2 to +2) and conviction level (0% to 100%).",
  "bivariate":
    "Involving two variables simultaneously, allowing for the analysis of both sentiment direction and the intensity or certainty behind that sentiment.",
  "heat map":
    "A two-dimensional data visualization where values are depicted by color intensity, showing concentrations and clusters of community sentiment.",
  "carbon offset":
    "A reduction or removal of greenhouse gas emissions made to compensate for emissions created elsewhere, often funded through certified environmental projects.",
  "ranked choice voting":
    "An electoral system in which voters rank candidates by preference on their ballots rather than choosing just a single candidate.",
  "zoning":
    "Municipal regulations that dictate how property in specific geographic zones can be used (e.g., residential, commercial, industrial, or mixed-use).",
  "gerrymandering":
    "The practice of establishing a political advantage for a particular party or group by manipulating the boundaries of electoral voting districts.",
};

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// In-memory rate limiter for dynamic embedding-based few-shot retrieval to prevent DB flooding
const EMBEDDING_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_EMBEDDING_QUERIES_PER_WINDOW = 30;
const embeddingRequestCounts = new Map<string, { count: number; resetAt: number }>();

function isEmbeddingRetrievalAllowed(clientIdentifier: string): boolean {
  const now = Date.now();

  // Periodic pruning if cache size grows large
  if (embeddingRequestCounts.size > 1000) {
    for (const [key, record] of embeddingRequestCounts.entries()) {
      if (now > record.resetAt) {
        embeddingRequestCounts.delete(key);
      }
    }
  }

  const record = embeddingRequestCounts.get(clientIdentifier);
  if (!record || now > record.resetAt) {
    embeddingRequestCounts.set(clientIdentifier, { count: 1, resetAt: now + EMBEDDING_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (record.count >= MAX_EMBEDDING_QUERIES_PER_WINDOW) {
    return false;
  }
  record.count += 1;
  return true;
}

function extractTrustedClientIp(req: NextRequest): string {
  // 1. Vercel trusted edge IP header (immutable by clients)
  const vercelIp = req.headers.get("x-vercel-ip");
  if (vercelIp && vercelIp.trim().length > 0) {
    return vercelIp.trim();
  }

  // 2. Direct upstream proxy client IP
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim().length > 0) {
    return realIp.trim();
  }

  // 3. X-Forwarded-For: In multi-proxy setups, the edge-appended trusted IP is the LAST element,
  // whereas the first element can be trivially spoofed by client headers.
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const segments = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (segments.length > 0) {
      return segments[segments.length - 1];
    }
  }

  return "anonymous";
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const level = (searchParams.get("level") || "general").trim().toLowerCase();
    const rawWords = (searchParams.get("words") || "")
      .split(",")
      .map((w) => w.trim().toLowerCase().replace(/^[^\w-]+|[^\w-]+$/g, ""))
      .filter((w) => w.length >= 4 && w.length <= 200);

    const uniqueWords = Array.from(new Set(rawWords)).slice(0, 40);
    if (uniqueWords.length === 0) {
      return NextResponse.json({ definitions: {} });
    }

    const targetLanguage = "en";
    const hashEntries = await Promise.all(
      uniqueWords.map(async (word) => {
        const hash = await sha256Hex(`${word}:${targetLanguage}:${level}`);
        return [hash, word] as const;
      })
    );
    const hashToWord = new Map(hashEntries);

    const supabase = await createClient();
    const { data, error } = await supabase
      .schema("valerie")
      .from("content_cache")
      .select("original_text_hash, cached_translation")
      .in("original_text_hash", hashEntries.map(([hash]) => hash))
      .eq("target_language", targetLanguage)
      .eq("target_reading_level", level);

    if (error) {
      return NextResponse.json({ definitions: {}, error: error.message }, { status: 200 });
    }

    const definitions: Record<string, string> = {};
    for (const row of data ?? []) {
      const key = row.original_text_hash
        ? hashToWord.get(row.original_text_hash)
        : undefined;
      if (key && row.cached_translation && !definitions[key]) {
        definitions[key] = row.cached_translation;
      }
    }

    return NextResponse.json({ definitions });
  } catch {
    return NextResponse.json({ definitions: {} }, { status: 200 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const word = (body.word ?? "").toString().trim();
    const targetLanguage = (body.targetLanguage ?? "en").toString().trim().slice(0, 10);
    const targetReadingLevel = (body.targetReadingLevel ?? "general").toString().trim().slice(0, 20);

    let embedding: number[] | undefined;
    if (body.embedding !== undefined) {
      if (
        Array.isArray(body.embedding) &&
        body.embedding.length > 0 &&
        body.embedding.length <= 1536 &&
        body.embedding.every(
          (val: unknown) => typeof val === "number" && Number.isFinite(val)
        )
      ) {
        embedding = body.embedding;
      } else {
        return NextResponse.json(
          {
            error:
              "The 'embedding' field, if provided, must be a non-empty array of at most 1536 finite numbers.",
          },
          { status: 400 }
        );
      }
    }

    if (!word || word.length > 200) {
      return NextResponse.json(
        { error: "The 'word' field is required and must be ≤200 characters." },
        { status: 400 }
      );
    }

    const normalizedWord = word.toLowerCase();
    const cacheKeyInput = `${normalizedWord}:${targetLanguage}:${targetReadingLevel}`;
    const hashKey = await sha256Hex(cacheKeyInput);

    // 1. Try reading from Supabase valerie.content_cache if available
    try {
      const supabase = await createClient();
      const { data: cached } = await supabase
        .schema("valerie")
        .from("content_cache")
        .select("cached_translation")
        .eq("original_text_hash", hashKey)
        .maybeSingle();

      if (cached?.cached_translation) {
        return NextResponse.json({
          definition: cached.cached_translation,
          source: "cache",
          hashKey,
        });
      }
    } catch {
      // Supabase connection or table not reachable; continue to AI / fallback
    }

    // Dynamic Few-Shot RAG injection if embedding provided (throttled against DB query flooding)
    let fewShotDemonstrations = "";
    if (embedding && embedding.length > 0) {
      const clientIp = extractTrustedClientIp(req);

      if (isEmbeddingRetrievalAllowed(clientIp)) {
        try {
          const { demonstrations } = await buildDynamicFewShotPrompt({
            baseSystemPrompt: "",
            embedding,
            options: {
              language: targetLanguage,
              readingLevel: targetReadingLevel,
            },
          });
          fewShotDemonstrations = demonstrations;
        } catch (err) {
          console.warn("[FewShotRAG] Semantic injection fallback:", err);
        }
      } else {
        console.warn(`[FewShotRAG] Throttling high-frequency embedding query for IP: ${clientIp}`);
      }
    }

    // 2. Try Google Gemini API if GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is present
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (geminiKey) {
      try {
        let prompt = `You are an empathetic, objective, non-partisan civic and political educator. Explain the term "${word}" in 2 concise, neutral sentences suitable for a ${targetReadingLevel} reader in ${targetLanguage}. Avoid any advocacy, jargon, or partisan framing.`;
        if (fewShotDemonstrations) {
          prompt = `${prompt}\n\n${fewShotDemonstrations}`;
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 150,
              },
            }),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const definition = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (definition) {
            // Write to cache if possible
            trySaveToCache(hashKey, targetLanguage, targetReadingLevel, definition, word);
            return NextResponse.json({
              definition,
              source: "gemini",
              hashKey,
              fewShotInjected: Boolean(fewShotDemonstrations),
            });
          }
        }
      } catch (err) {
        console.warn("[Gemini API] Failed to fetch definition:", err);
      }
    }

    // 3. Try OpenAI API if OPENAI_API_KEY is present
    const openAIKey = process.env.OPENAI_API_KEY;
    if (openAIKey) {
      try {
        const baseSystemPrompt = `You are an empathetic, objective, non-partisan civic and political educator. Calibrate your response for a ${targetReadingLevel}-level reader in ${targetLanguage}. Provide 2 neutral, clear sentences explaining the concept with zero bias.`;
        const systemPrompt = fewShotDemonstrations
          ? injectFewShotSystemPrompt(baseSystemPrompt, fewShotDemonstrations)
          : baseSystemPrompt;
        const userPrompt = `Define "${word}" in plain, non-partisan language.`;

        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            max_tokens: 150,
            temperature: 0.2,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const definition = data.choices?.[0]?.message?.content?.trim();
          if (definition) {
            trySaveToCache(hashKey, targetLanguage, targetReadingLevel, definition, word);
            return NextResponse.json({
              definition,
              source: "openai",
              hashKey,
              fewShotInjected: Boolean(fewShotDemonstrations),
            });
          }
        }
      } catch (err) {
        console.warn("[OpenAI API] Failed to fetch definition:", err);
      }
    }

    // 4. Fallback: Lookup local educational glossary or construct empathetic definition
    const directFallback = FALLBACK_DEFINITIONS[normalizedWord] ||
      FALLBACK_DEFINITIONS[normalizedWord.replace(/[_\-]/g, " ")];

    const fallbackDefinition = directFallback ||
      `"${word}" is a key civic or policy concept. In community deliberation, it refers to terms or frameworks that shape public decision-making and collective outcome planning.`;

    // Attempt to persist the fallback definition
    trySaveToCache(hashKey, targetLanguage, targetReadingLevel, fallbackDefinition, word);

    return NextResponse.json({
      definition: fallbackDefinition,
      source: directFallback ? "cache" : "ai-fallback",
      hashKey,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}

async function trySaveToCache(
  hashKey: string,
  targetLanguage: string,
  targetReadingLevel: string,
  definition: string,
  originalText?: string
) {
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .schema("valerie")
      .from("content_cache")
      .upsert(
        {
          original_text_hash: hashKey,
          original_text: originalText,
          target_language: targetLanguage,
          target_reading_level: targetReadingLevel,
          cached_translation: definition,
        },
        { onConflict: "original_text_hash,target_language,target_reading_level" }
      );
    if (error) {
      console.warn("[ContentCache] Cache write error:", error.message);
    }
  } catch (err) {
    console.warn("[ContentCache] Failed to persist definition:", err);
  }
}
