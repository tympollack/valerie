"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

export interface ActiveTermDefinition {
  word: string;
  text: string;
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

    const candidates = Array.from(
      new Set(
        proposition
          .toLowerCase()
          .replace(/[^\w\s-]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4)
      )
    );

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
