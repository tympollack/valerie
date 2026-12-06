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

function renderSegmentWithCachedTerms(
  segment: string,
  keyPrefix: string,
  options?: ParseQuestionTooltipOptions
): React.ReactNode {
  const definitions = options?.definitions
  if (!segment || !definitions || Object.keys(definitions).length === 0) {
    return segment
  }

  const terms = Array.from(
    new Set(
      Object.keys(definitions)
        .map(normalizeDefinitionKey)
        .filter(Boolean)
    )
  ).sort((a, b) => b.length - a.length)
  if (terms.length === 0) return segment

  const segmentLower = segment.toLowerCase()
  const rendered: React.ReactNode[] = []
  let cursor = 0

  while (cursor < segment.length) {
    let earliest: { index: number; term: string } | null = null

    for (const term of terms) {
      const index = findTermOccurrence(segmentLower, term, cursor)
      if (index === -1) continue
      if (
        !earliest ||
        index < earliest.index ||
        (index === earliest.index && term.length > earliest.term.length)
      ) {
        earliest = { index, term }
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
    rendered.push(
      <button
        key={`${keyPrefix}-${earliest.index}`}
        type="button"
        onClick={() => options?.onInspectTerm?.(matchedText)}
        onMouseEnter={() => options?.onInspectTerm?.(matchedText)}
        className="inline underline decoration-dotted decoration-cyan-400 underline-offset-4 text-cyan-200 hover:text-cyan-100 cursor-pointer"
      >
        {matchedText}
      </button>
    )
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

  // 1. Check for explicit bracketed syntax like [[pedestrian-only zone]]
  const bracketRegex = /\[\[(.*?)\]\]/g
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  if (text.includes("[[")) {
    while ((match = bracketRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          renderSegmentWithCachedTerms(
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
      parts.push(
        renderSegmentWithCachedTerms(
          text.substring(lastIndex),
          `post-bracket-${lastIndex}`,
          options
        )
      )
    }
    return <>{parts}</>
  }

  // 2. Automatic keyword extraction
  const escapedTerms = [...KNOWN_GLOSSARY_TERMS].sort((a, b) => b.length - a.length)
  const regex = new RegExp(`\\b(${escapedTerms.join("|")})\\b`, "gi")

  const elements: React.ReactNode[] = []
  let currIndex = 0
  let keywordMatch: RegExpExecArray | null

  while ((keywordMatch = regex.exec(text)) !== null) {
    if (keywordMatch.index > currIndex) {
      elements.push(
        renderSegmentWithCachedTerms(
          text.substring(currIndex, keywordMatch.index),
          `pre-kw-${keywordMatch.index}`,
          options
        )
      )
    }
    const matchedTerm = keywordMatch[0]
    elements.push(
      <ValerieTooltip
        key={`auto-${keywordMatch.index}`}
        word={matchedTerm.toLowerCase()}
      >
        {matchedTerm}
      </ValerieTooltip>
    )
    currIndex = keywordMatch.index + matchedTerm.length
  }

  if (currIndex < text.length) {
    elements.push(
      renderSegmentWithCachedTerms(
        text.substring(currIndex),
        `post-kw-${currIndex}`,
        options
      )
    )
  }

  return <>{elements}</>
}
