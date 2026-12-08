"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

export interface ActiveTermDefinition {
  word: string;
  text: string;
}

const MAX_BATCH_CANDIDATES = 40;
const MAX_BATCH_REQUESTS = 8;
const MIN_CANDIDATE_LENGTH = 4;
const MAX_CANDIDATE_LENGTH = 200;
const MAX_PHRASE_WORDS = 3;

export function buildCandidateTerms(proposition: string): string[] {
  const tokens = proposition
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .map((token) => token.replace(/^-+|-+$/g, ""))
    .filter(Boolean);

  const singleWords = Array.from(
    new Set(
      tokens.filter(
        (word) =>
          word.length >= MIN_CANDIDATE_LENGTH &&
          word.length <= MAX_CANDIDATE_LENGTH
      )
    )
  );
  const phrases: string[] = [];
  const seenPhrases = new Set<string>();

  for (let length = 2; length <= MAX_PHRASE_WORDS; length++) {
    for (let index = 0; index + length <= tokens.length; index++) {
      const phrase = tokens.slice(index, index + length).join(" ");
      if (
        phrase.length < MIN_CANDIDATE_LENGTH ||
        phrase.length > MAX_CANDIDATE_LENGTH
      ) {
        continue;
      }
      if (!seenPhrases.has(phrase)) {
        seenPhrases.add(phrase);
        phrases.push(phrase);
      }
    }
  }

  return [...singleWords, ...phrases].slice(
    0,
    MAX_BATCH_CANDIDATES * MAX_BATCH_REQUESTS
  );
}

function chunkCandidates(
  candidates: string[],
  batchSize: number,
  maxBatches: number
): string[][] {
  const batches: string[][] = [];
  for (
    let index = 0;
    index < candidates.length && batches.length < maxBatches;
    index += batchSize
  ) {
    batches.push(candidates.slice(index, index + batchSize));
  }
  return batches;
}

/**
 * Batch-fetches cached definitions for candidate terms and phrases (>= 4 chars)
 * in a proposition from GET /api/simplify-word across bounded batches and
 * supports on-demand inspection with POST /api/simplify-word fallback.
 */
export function useCachedTermDefinitions(
  proposition: string,
  readingLevel: string = "general"
) {
  const [definitionState, setDefinitionState] = useState<{
    proposition: string;
    readingLevel: string;
    map: Record<string, string>;
  }>({ proposition, readingLevel, map: {} });
  const [activeState, setActiveState] = useState<{
    proposition: string;
    readingLevel: string;
    term: ActiveTermDefinition | null;
  }>({ proposition, readingLevel, term: null });

  const definitions = useMemo(
    () =>
      definitionState.proposition === proposition &&
      definitionState.readingLevel === readingLevel
        ? definitionState.map
        : {},
    [definitionState, proposition, readingLevel]
  );
  const activeTerm =
    activeState.proposition === proposition &&
    activeState.readingLevel === readingLevel
      ? activeState.term
      : null;

  const setActiveTerm = useCallback(
    (term: ActiveTermDefinition | null) => {
      setActiveState({ proposition, readingLevel, term });
    },
    [proposition, readingLevel]
  );

  useEffect(() => {
    let cancelled = false;

    const candidates = buildCandidateTerms(proposition);

    if (candidates.length === 0 || typeof fetch !== "function") {
      return;
    }

    const batches = chunkCandidates(
      candidates,
      MAX_BATCH_CANDIDATES,
      MAX_BATCH_REQUESTS
    );

    Promise.all(
      batches.map((batch) => {
        const params = new URLSearchParams({
          words: batch.join(","),
          level: readingLevel,
        });

        return Promise.resolve()
          .then(() => fetch(`/api/simplify-word?${params.toString()}`))
          .then((r) => r.json())
          .catch(() => null);
      })
    )
      .then((responses) => {
        if (cancelled) return;
        const merged: Record<string, string> = {};
        let hasDefinitions = false;

        for (const response of responses) {
          if (response?.definitions && typeof response.definitions === "object") {
            hasDefinitions = true;
            Object.assign(merged, response.definitions);
          }
        }

        if (hasDefinitions) {
          setDefinitionState({ proposition, readingLevel, map: merged });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [proposition, readingLevel]);

  const handleInspectTerm = useCallback(
    async (rawWord: string) => {
      const key = rawWord.toLowerCase().replace(/^[^\w-]+|[^\w-]+$/g, "");
      if (!key) return;

      if (definitions[key]) {
        setActiveState({
          proposition,
          readingLevel,
          term: { word: rawWord, text: definitions[key] },
        });
        return;
      }

      if (typeof fetch !== "function") return;

      try {
        // Fallback to POST /api/simplify-word if not yet in local map
        const res = await fetch("/api/simplify-word", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            word: key,
            targetReadingLevel: readingLevel,
          }),
        });
        const data = await res.json();
        if (data?.definition) {
          setDefinitionState((prev) => ({
            proposition,
            readingLevel,
            map: {
              ...(prev.proposition === proposition &&
              prev.readingLevel === readingLevel
                ? prev.map
                : {}),
              [key]: data.definition,
            },
          }));
          setActiveState({
            proposition,
            readingLevel,
            term: { word: rawWord, text: data.definition },
          });
        }
      } catch {
        // Ignore transient network errors when inspecting a term
      }
    },
    [definitions, proposition, readingLevel]
  );

  return {
    definitions,
    activeTerm,
    setActiveTerm,
    handleInspectTerm,
  };
}
