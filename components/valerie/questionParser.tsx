import React from "react"
import { ValerieTooltip } from "@/components/valerie/ValerieTooltip"

export const KNOWN_GLOSSARY_TERMS = [
  "pedestrian-only zone",
  "congestion pricing",
  "likert scale",
  "commit-and-reveal period",
  "commit-and-reveal",
  "community sentiment",
  "bivariate scoring",
  "bivariate",
  "heat map",
  "carbon offset",
  "ranked choice voting",
  "zoning",
  "gerrymandering",
]

export interface ParseQuestionTooltipOptions {
  definitions?: Record<string, string>
  onInspectTerm?: (rawWord: string) => void
}

type TermSource = "glossary" | "cached"

interface CandidateTerm {
  term: string
  source: TermSource
}

function normalizeDefinitionKey(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\w-]+|[^\w-]+$/g, "")
}

function isTermCharacter(char: string | undefined): boolean {
  return Boolean(char && /[\w-]/.test(char))
}

function findTermOccurrence(
  segmentLower: string,
  term: string,
  fromIndex: number
): number {
  let index = segmentLower.indexOf(term, fromIndex)
  while (index !== -1) {
    const end = index + term.length
    if (
      !isTermCharacter(segmentLower[index - 1]) &&
      !isTermCharacter(segmentLower[end])
    ) {
      return index
    }
    index = segmentLower.indexOf(term, index + 1)
  }
  return -1
}

function buildUnbracketedCandidates(
  definitions?: Record<string, string>
): CandidateTerm[] {
  const glossaryTerms = KNOWN_GLOSSARY_TERMS.map(normalizeDefinitionKey).filter(
    Boolean
  )
  const glossarySet = new Set(glossaryTerms)
  const candidates: CandidateTerm[] = Array.from(glossarySet).map((term) => ({
    term,
    source: "glossary",
  }))

  if (definitions) {
    const seenCached = new Set<string>()
    for (const [rawKey, definition] of Object.entries(definitions)) {
      if (!definition) continue
      const normalized = normalizeDefinitionKey(rawKey)
      if (!normalized || glossarySet.has(normalized) || seenCached.has(normalized)) {
        continue
      }
      seenCached.add(normalized)
      candidates.push({ term: normalized, source: "cached" })
    }
  }

  return candidates.sort((a, b) => {
    if (b.term.length !== a.term.length) return b.term.length - a.term.length
    if (a.source === b.source) return 0
    return a.source === "glossary" ? -1 : 1
  })
}

function renderUnbracketedSegment(
  segment: string,
  keyPrefix: string,
  options?: ParseQuestionTooltipOptions
): React.ReactNode {
  if (!segment) return segment

  const candidates = buildUnbracketedCandidates(options?.definitions)
  if (candidates.length === 0) return segment

  const segmentLower = segment.toLowerCase()
  const rendered: React.ReactNode[] = []
  let cursor = 0

  while (cursor < segment.length) {
    let earliest: { index: number; term: string; source: TermSource } | null = null

    for (const candidate of candidates) {
      const index = findTermOccurrence(segmentLower, candidate.term, cursor)
      if (index === -1) continue
      if (
        !earliest ||
        index < earliest.index ||
        (index === earliest.index &&
          (candidate.term.length > earliest.term.length ||
            (candidate.term.length === earliest.term.length &&
              candidate.source === "glossary" &&
              earliest.source !== "glossary")))
      ) {
        earliest = { index, term: candidate.term, source: candidate.source }
      }
    }

    if (!earliest) break

    if (earliest.index > cursor) {
      rendered.push(segment.substring(cursor, earliest.index))
    }

    const matchedText = segment.substring(
      earliest.index,
      earliest.index + earliest.term.length
    )

    if (earliest.source === "glossary") {
      rendered.push(
        <ValerieTooltip
          key={`${keyPrefix}-auto-${earliest.index}`}
          word={matchedText.toLowerCase()}
        >
          {matchedText}
        </ValerieTooltip>
      )
    } else {
      rendered.push(
        <button
          key={`${keyPrefix}-cached-${earliest.index}`}
          type="button"
          onClick={() => options?.onInspectTerm?.(matchedText)}
          onMouseEnter={() => options?.onInspectTerm?.(matchedText)}
          className="inline underline decoration-dotted decoration-cyan-400 underline-offset-4 text-cyan-200 hover:text-cyan-100 cursor-pointer"
        >
          {matchedText}
        </button>
      )
    }

    cursor = earliest.index + earliest.term.length
  }

  if (cursor < segment.length) {
    rendered.push(segment.substring(cursor))
  }

  return rendered
}

/**
 * Parses raw text for bracketed [[term]] patterns, known civic keywords,
 * or pre-fetched cached term definitions, replacing them with interactive
 * tooltips or highlight buttons.
 */
export function parseQuestionWithTooltips(
  text: string,
  options?: ParseQuestionTooltipOptions
): React.ReactNode {
  if (!text) return null

  const bracketRegex = /\[\[(.*?)\]\]/g
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  // 1. Preserve explicit bracketed syntax like [[pedestrian-only zone]],
  // while matching built-in glossary and cached terms across unbracketed segments.
  while ((match = bracketRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        renderUnbracketedSegment(
          text.substring(lastIndex, match.index),
          `pre-bracket-${match.index}`,
          options
        )
      )
    }
    const term = match[1]
    parts.push(
      <ValerieTooltip key={`bracket-${match.index}`} word={term}>
        {term}
      </ValerieTooltip>
    )
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    const prefix = lastIndex === 0 ? "seg" : `post-bracket-${lastIndex}`
    parts.push(
      renderUnbracketedSegment(text.substring(lastIndex), prefix, options)
    )
  }

  return <>{parts}</>
}
