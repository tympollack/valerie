"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

export interface ActiveTermDefinition {
  word: string;
  text: string;
}

const MAX_BATCH_CANDIDATES = 40;
const MAX_PHRASE_WORDS = 3;

function buildCandidateTerms(proposition: string): string[] {
  const tokens = proposition
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const singleWords = Array.from(
    new Set(tokens.filter((word) => word.length >= 4))
  );
  const phrases: string[] = [];
  const seenPhrases = new Set<string>();

  for (let length = 2; length <= MAX_PHRASE_WORDS; length++) {
    for (let index = 0; index + length <= tokens.length; index++) {
      const parts = tokens.slice(index, index + length);
      const contentWordCount = parts.filter((part) => part.length >= 4).length;
      if (contentWordCount < 2) continue;

      const phrase = parts.join(" ");
      if (!seenPhrases.has(phrase)) {
        seenPhrases.add(phrase);
        phrases.push(phrase);
      }
    }
  }

  return [...singleWords, ...phrases].slice(0, MAX_BATCH_CANDIDATES);
}

/**
 * Batch-fetches cached definitions for candidate terms (>= 4 chars) in a
 * proposition from GET /api/simplify-word and supports on-demand inspection
 * with POST /api/simplify-word fallback.
 */
export function useCachedTermDefinitions(
  proposition: string,
  readingLevel: string = "general"
) {
  const [definitionState, setDefinitionState] = useState<{
    proposition: string;
    map: Record<string, string>;
  }>({ proposition, map: {} });
  const [activeState, setActiveState] = useState<{
    proposition: string;
    term: ActiveTermDefinition | null;
  }>({ proposition, term: null });

  const definitions = useMemo(
    () =>
      definitionState.proposition === proposition ? definitionState.map : {},
    [definitionState, proposition]
  );
  const activeTerm =
    activeState.proposition === proposition ? activeState.term : null;

  const setActiveTerm = useCallback(
    (term: ActiveTermDefinition | null) => {
      setActiveState({ proposition, term });
    },
    [proposition]
  );

  useEffect(() => {
    let cancelled = false;

    const candidates = buildCandidateTerms(proposition);

    if (candidates.length === 0 || typeof fetch !== "function") {
      return;
    }

    const params = new URLSearchParams({
      words: candidates.join(","),
      level: readingLevel,
    });

    Promise.resolve()
      .then(() => fetch(`/api/simplify-word?${params.toString()}`))
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.definitions) {
          setDefinitionState({ proposition, map: d.definitions });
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
            map: {
              ...(prev.proposition === proposition ? prev.map : {}),
              [key]: data.definition,
            },
          }));
          setActiveState({
            proposition,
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
