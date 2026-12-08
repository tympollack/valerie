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
  regex: RegExp
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function normalizeDefinitionKey(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\w-]+|[^\w-]+$/g, "")
}

function isWordCharacter(char: string | undefined): boolean {
  return Boolean(char && /\w/.test(char))
}

function isTermCharacter(char: string | undefined): boolean {
  return Boolean(char && /[\w-]/.test(char))
}

function findTermOccurrence(
  segment: string,
  candidate: CandidateTerm,
  fromIndex: number
): { index: number; length: number } | null {
  const { regex, source } = candidate
  const isBoundaryChar =
    source === "glossary" ? isWordCharacter : isTermCharacter

  regex.lastIndex = fromIndex
  let match: RegExpExecArray | null
  while ((match = regex.exec(segment)) !== null) {
    const index = match.index
    const length = match[0].length
    const end = index + length
    if (!isBoundaryChar(segment[index - 1]) && !isBoundaryChar(segment[end])) {
      return { index, length }
    }
    regex.lastIndex = index + 1
  }
  return null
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
    regex: new RegExp(escapeRegExp(term), "gi"),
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
      candidates.push({
        term: normalized,
        source: "cached",
        regex: new RegExp(escapeRegExp(normalized), "gi"),
      })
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

  const rendered: React.ReactNode[] = []
  let cursor = 0

  while (cursor < segment.length) {
    let earliest: { index: number; length: number; source: TermSource } | null = null

    for (const candidate of candidates) {
      const occurrence = findTermOccurrence(segment, candidate, cursor)
      if (!occurrence) continue
      if (
        !earliest ||
        occurrence.index < earliest.index ||
        (occurrence.index === earliest.index &&
          (occurrence.length > earliest.length ||
            (occurrence.length === earliest.length &&
              candidate.source === "glossary" &&
              earliest.source !== "glossary")))
      ) {
        earliest = {
          index: occurrence.index,
          length: occurrence.length,
          source: candidate.source,
        }
      }
    }

    if (!earliest) break

    if (earliest.index > cursor) {
      rendered.push(segment.substring(cursor, earliest.index))
    }

    const matchedText = segment.substring(
      earliest.index,
      earliest.index + earliest.length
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

    cursor = earliest.index + earliest.length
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
