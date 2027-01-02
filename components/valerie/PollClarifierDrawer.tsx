"use client"

import { useState, useCallback, useRef, type FormEvent, type KeyboardEvent } from "react"
import {
  ChevronDown,
  Send,
  Sparkles,
  UserCheck,
  ExternalLink,
  AlertCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  CLARIFIER_PERSONAS,
  buildDeterministicNpovFallback,
  isDirectiveVotingPrompt,
  type ClarifierPersona,
} from "@/lib/valerie/pollClarifier"
import { getMockPollById } from "@/lib/mock/valerieFixtures"
import { useClarifierPersona } from "@/hooks/useClarifierPersona"
import { cn } from "@/lib/utils"

export interface PollClarifierDrawerProps {
  pollId: string
  questionText: string
  className?: string
}

interface ClarifierEntry {
  id: string
  persona: ClarifierPersona
  question: string
  answer: string
  source: string
  cached: boolean
}

interface QuickActionChip {
  label: string
  question: string
}

const STARTER_CHIPS: readonly QuickActionChip[] = [
  {
    label: "💰 Tax / Wallet Impact",
    question: "How does this impact taxes and my wallet?",
  },
  {
    label: "🏛️ Who Drafted This?",
    question: "Who drafted or sponsored this ballot measure?",
  },
  {
    label: "Explain this in plain English",
    question: "Explain this in plain English",
  },
]

const PERSONA_OPTIONS: readonly ClarifierPersona[] = ["clarence", "clarise"]

interface ClarifyApiResponse {
  answer?: string
  source?: string
  cached?: boolean
  persona?: ClarifierPersona
  error?: string
}

function getSourceBadgeLabel(source: string, cached: boolean): string {
  if (cached) return "Instant Cache"
  if (source === "mock") return "Sandbox Guide"
  return "Plain-Language Guide"
}

export function PollClarifierDrawer({
  pollId,
  questionText,
  className,
}: PollClarifierDrawerProps) {
  const [persona, setPersona] = useClarifierPersona()
  const [isOpen, setIsOpen] = useState(false)
  const [customQuestion, setCustomQuestion] = useState("")
  const [entries, setEntries] = useState<ClarifierEntry[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isAdvocateOpen, setIsAdvocateOpen] = useState(false)
  const [advocateSummary, setAdvocateSummary] = useState("")
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle")
  const radioRefs = useRef<Partial<Record<ClarifierPersona, HTMLButtonElement | null>>>({})

  const handlePersonaKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      const count = PERSONA_OPTIONS.length
      let targetIndex: number | null = null

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        targetIndex = (currentIndex + 1) % count
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        targetIndex = (currentIndex - 1 + count) % count
      } else if (event.key === "Home") {
        targetIndex = 0
      } else if (event.key === "End") {
        targetIndex = count - 1
      }

      if (targetIndex === null) return
      event.preventDefault()
      const nextPersona = PERSONA_OPTIONS[targetIndex]
      setPersona(nextPersona)
      radioRefs.current[nextPersona]?.focus()
    },
    [setPersona]
  )

  const activePersonaMeta = CLARIFIER_PERSONAS[persona]

  const askQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim()
      if (!trimmed || isLoading) return

      const requestPersona = persona
      setErrorMsg(null)
      setIsLoading(true)

      try {
        if (process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE === "true") {
          const mockFixture = getMockPollById(pollId)
          const isDirective = isDirectiveVotingPrompt(trimmed)
          const answer = buildDeterministicNpovFallback(
            {
              id: pollId,
              question_text: questionText,
              axis_category: mockFixture?.axis_category,
              scope_tier: mockFixture?.scope_tier,
              detected_locales: mockFixture?.detected_locales,
              source_urls: mockFixture?.source_urls,
              related_ecosystem_refs: mockFixture?.related_ecosystem_refs,
            },
            trimmed,
            isDirective,
            requestPersona
          )
          setEntries((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${prev.length}`,
              persona: requestPersona,
              question: trimmed,
              answer,
              source: "mock",
              cached: false,
            },
          ])
          setCustomQuestion("")
          return
        }

        const res = await fetch(`/api/poll/${encodeURIComponent(pollId)}/clarify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: trimmed,
            persona: requestPersona,
            questionText,
          }),
        })

        const data = (await res.json()) as ClarifyApiResponse
        if (!res.ok || !data.answer) {
          setErrorMsg(data.error || "Unable to fetch a plain-language explanation right now.")
          return
        }

        setEntries((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${prev.length}`,
            persona: data.persona ?? requestPersona,
            question: trimmed,
            answer: data.answer as string,
            source: data.source || "fallback",
            cached: Boolean(data.cached),
          },
        ])
        setCustomQuestion("")
      } catch {
        setErrorMsg("Unable to reach the ballot clarifier. Please try again.")
      } finally {
        setIsLoading(false)
      }
    },
    [isLoading, persona, pollId, questionText]
  )

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void askQuestion(customQuestion)
  }

  const handleToggleAdvocate = () => {
    setIsAdvocateOpen((prev) => {
      const next = !prev
      if (next && !advocateSummary.trim()) {
        const lastQuestion = entries[entries.length - 1]?.question
        const cleanText = questionText.replace(/\[\[|\]\]/g, "").trim()
        setAdvocateSummary(
          lastQuestion
            ? `Question about "${cleanText}": ${lastQuestion}`
            : `I would like plain-language help understanding: "${cleanText}"`
        )
      }
      return next
    })
  }

  const conciergeHref = "https://hub.sunshade.icu/concierge"
  const handoffText = `[Ballot ${pollId}] ${advocateSummary.trim()}`

  const handleCopyHandoff = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(handoffText)
        setCopyState("copied")
        return
      } catch {
        setCopyState("manual")
        return
      }
    }
    setCopyState("manual")
  }

  return (
    <div
      data-testid="poll-clarifier-drawer"
      style={{ contain: "layout" }}
      className={cn(
        "overflow-hidden rounded-2xl border border-cyan-500/30 bg-slate-950/90 backdrop-blur-xl",
        className
      )}
    >
      {/* Fixed-height header row: expandable trigger + persistent [ Clarence | Clarise ] toggle pill */}
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-controls="poll-clarifier-panel"
          data-testid="poll-clarifier-toggle"
          className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm font-semibold text-slate-100 transition-colors hover:bg-cyan-950/40 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none sm:text-base"
        >
          <span className="leading-snug">
            <span aria-hidden="true" className="mr-1.5">
              💬
            </span>
            Ask {activePersonaMeta.label} how this impacts your wallet{" "}
            <span aria-hidden="true">→</span>
          </span>
          <ChevronDown
            className={cn(
              "h-5 w-5 shrink-0 text-cyan-300 transition-transform duration-200 motion-reduce:transition-none",
              isOpen && "rotate-180"
            )}
          />
        </button>

        {/* Persistent Persona Toggle Pill */}
        <div
          role="radiogroup"
          aria-label="Choose clarifier assistant"
          data-testid="clarifier-persona-toggle"
          className="inline-flex shrink-0 items-center self-start rounded-full border border-slate-700 bg-slate-900 p-1 sm:self-center"
        >
          {PERSONA_OPTIONS.map((option, index) => {
            const isSelected = persona === option
            const label = CLARIFIER_PERSONAS[option].label
            return (
              <button
                key={option}
                ref={(el) => {
                  radioRefs.current[option] = el
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setPersona(option)}
                onKeyDown={(e) => handlePersonaKeyDown(e, index)}
                className={cn(
                  "min-h-[44px] min-w-[88px] cursor-pointer rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:outline-none",
                  isSelected
                    ? "bg-cyan-400 text-slate-950 shadow-sm"
                    : "text-slate-200 hover:bg-slate-800 hover:text-white"
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Zero-layout-shift smooth CSS grid accordion */}
      <div
        id="poll-clarifier-panel"
        aria-hidden={!isOpen}
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
          isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr] invisible pointer-events-none"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="max-h-[560px] space-y-4 overflow-y-auto border-t border-slate-800/90 p-5">
            {/* Active Persona Lens Subtitle */}
            <p
              data-testid="clarifier-persona-tagline"
              className="text-sm leading-relaxed text-slate-200"
            >
              <span className="font-semibold text-cyan-300">{activePersonaMeta.label}:</span>{" "}
              {activePersonaMeta.tagline}
            </p>

            {/* Quick-Action Query Chips */}
            <div className="flex flex-wrap gap-2">
              {STARTER_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void askQuestion(chip.question)}
                  className="min-h-[44px] cursor-pointer rounded-full border border-cyan-400/40 bg-cyan-950/60 px-4 py-2 text-sm font-medium text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-900/70 focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:outline-none disabled:opacity-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Custom Question Form */}
            <form onSubmit={handleFormSubmit} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value)}
                maxLength={500}
                placeholder={`Ask ${activePersonaMeta.label} about costs, rules, or community impact...`}
                aria-label="Ask a question about this ballot"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-slate-100 placeholder:text-slate-300 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 focus:outline-none sm:text-base"
              />
              <Button
                type="submit"
                disabled={isLoading || !customQuestion.trim()}
                className="min-h-[44px] cursor-pointer gap-2 rounded-xl bg-cyan-400 px-5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 focus-visible:ring-2 focus-visible:ring-cyan-200"
              >
                <Send className="h-4 w-4" />
                <span>{isLoading ? "Checking..." : "Ask"}</span>
              </Button>
            </form>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-400/50 bg-rose-950/60 p-3.5 text-sm text-rose-100"
              >
                <AlertCircle className="h-5 w-5 shrink-0 text-rose-300" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Responses */}
            <div aria-live="polite" aria-busy={isLoading} className="space-y-3">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  data-testid="clarifier-response-card"
                  className="space-y-2.5 rounded-xl border border-slate-700 bg-slate-900/80 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-cyan-200">{entry.question}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-slate-600 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-100">
                        {CLARIFIER_PERSONAS[entry.persona].label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-950/70 px-2.5 py-0.5 text-xs font-medium text-cyan-200">
                        <Sparkles className="h-3.5 w-3.5" />
                        {getSourceBadgeLabel(entry.source, entry.cached)}
                      </span>
                    </div>
                  </div>
                  <p className="text-base leading-relaxed text-slate-100">{entry.answer}</p>
                </div>
              ))}
            </div>

            {/* Persistent Local Neighbor Advocate Escalation Link */}
            <div className="space-y-3 border-t border-slate-800/90 pt-3">
              <button
                type="button"
                onClick={handleToggleAdvocate}
                aria-expanded={isAdvocateOpen}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-left text-sm font-medium text-slate-100 transition-colors hover:border-amber-400/60 hover:text-amber-200 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
              >
                <span className="flex items-center gap-2">
                  <UserCheck className="h-5 w-5 shrink-0 text-amber-300" />
                  <span>Still confused? Request a check-in from your local neighbor advocate</span>
                </span>
                <ChevronDown
                  className={cn(
                    "h-5 w-5 shrink-0 text-amber-300 transition-transform duration-200 motion-reduce:transition-none",
                    isAdvocateOpen && "rotate-180"
                  )}
                />
              </button>

              {isAdvocateOpen && (
                <div
                  data-testid="hub-advocate-panel"
                  className="space-y-3 rounded-xl border border-amber-400/50 bg-amber-950/25 p-4 text-sm"
                >
                  <p className="leading-relaxed text-slate-100">
                    Review or edit your question below, then open the SunShade Hub Advocate Concierge.
                  </p>
                  <Textarea
                    value={advocateSummary}
                    onChange={(e) => {
                      setAdvocateSummary(e.target.value)
                      setCopyState("idle")
                    }}
                    rows={2}
                    maxLength={400}
                    aria-label="Question summary for your local advocate"
                    className="resize-none border-slate-700 bg-slate-950/80 text-sm text-slate-100"
                  />
                  <p className="text-xs leading-relaxed text-slate-200">
                    For your privacy, your question is never placed in the URL. Copy it first, then open the Hub Advocate Concierge.
                  </p>
                  {copyState === "copied" && (
                    <p role="status" className="text-sm font-medium text-emerald-300">
                      Question copied — paste it into the Hub Advocate Concierge.
                    </p>
                  )}
                  {copyState === "manual" && (
                    <div
                      role="alert"
                      className="space-y-2 rounded-lg border border-amber-400/50 bg-slate-950/90 p-3"
                    >
                      <p className="text-xs font-medium text-amber-200">
                        Clipboard access is unavailable. Select and copy the text below manually (Ctrl/Cmd+C), then paste it into the Hub Advocate Concierge.
                      </p>
                      <input
                        type="text"
                        readOnly
                        value={handoffText}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label="Full advocate handoff text to copy manually"
                        data-testid="hub-advocate-manual-copy"
                        className="min-h-[44px] w-full rounded-md border border-slate-600 bg-slate-900 px-3 text-sm text-slate-100 focus:border-amber-300 focus:outline-none"
                      />
                    </div>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleCopyHandoff()}
                      className="min-h-[44px] flex-1 cursor-pointer rounded-lg border-amber-400/60 bg-slate-950/80 px-4 text-sm font-semibold text-amber-200 hover:bg-amber-950/50 focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      Copy Question
                    </Button>
                    <a
                      href={conciergeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
                    >
                      <span>Open Hub Advocate Concierge</span>
                      <ExternalLink className="h-4 w-4 text-slate-950" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
