"use client"

import { useState, useCallback, type FormEvent } from "react"
import {
  ChevronDown,
  HelpCircle,
  Send,
  Sparkles,
  UserCheck,
  ExternalLink,
  AlertCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  buildDeterministicNpovFallback,
  isDirectiveVotingPrompt,
} from "@/lib/valerie/pollClarifier"
import { cn } from "@/lib/utils"

export interface PollClarifierDrawerProps {
  pollId: string
  questionText: string
  className?: string
}

interface ClarifierEntry {
  id: string
  question: string
  answer: string
  source: string
  cached: boolean
}

const STARTER_CHIPS: readonly string[] = [
  "Explain this in plain English",
  "Who pays for this?",
  "What are the main arguments against it?",
]

interface ClarifyApiResponse {
  answer?: string
  source?: string
  cached?: boolean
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
  const [isOpen, setIsOpen] = useState(false)
  const [customQuestion, setCustomQuestion] = useState("")
  const [entries, setEntries] = useState<ClarifierEntry[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isAdvocateOpen, setIsAdvocateOpen] = useState(false)
  const [advocateSummary, setAdvocateSummary] = useState("")
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle")

  const askQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim()
      if (!trimmed || isLoading) return

      setErrorMsg(null)
      setIsLoading(true)

      try {
        if (process.env.NEXT_PUBLIC_VALERIE_MOCK_MODE === "true") {
          const isDirective = isDirectiveVotingPrompt(trimmed)
          const answer = buildDeterministicNpovFallback(
            { id: pollId, question_text: questionText },
            trimmed,
            isDirective
          )
          setEntries((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${prev.length}`,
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
          body: JSON.stringify({ question: trimmed, questionText }),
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
    [isLoading, pollId, questionText]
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
      className={cn(
        "overflow-hidden rounded-2xl border border-cyan-500/25 bg-slate-950/80 backdrop-blur-xl",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="poll-clarifier-panel"
        data-testid="poll-clarifier-toggle"
        className="flex min-h-[44px] w-full cursor-pointer items-center justify-between px-5 py-3 text-left text-xs font-semibold text-slate-100 transition-colors hover:bg-cyan-950/30 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none"
      >
        <span className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-cyan-400" />
          <span>Ask a Question About This Ballot</span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-cyan-400 transition-transform duration-200",
            isOpen && "rotate-180"
          )}
        />
      </button>

      {isOpen && (
        <div
          id="poll-clarifier-panel"
          className="space-y-4 border-t border-slate-800/80 p-5"
        >
          {/* Starter Chips */}
          <div className="flex flex-wrap gap-2">
            {STARTER_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isLoading}
                onClick={() => void askQuestion(chip)}
                className="min-h-[44px] cursor-pointer rounded-full border border-cyan-500/30 bg-cyan-950/40 px-3.5 py-2 text-xs font-medium text-cyan-200 transition-colors hover:border-cyan-400 hover:bg-cyan-900/50 focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:outline-none disabled:opacity-50"
              >
                {chip}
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
              placeholder="Ask about costs, rules, or community impact..."
              aria-label="Ask a question about this ballot"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 text-xs text-slate-100 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none"
            />
            <Button
              type="submit"
              disabled={isLoading || !customQuestion.trim()}
              className="min-h-[44px] cursor-pointer gap-1.5 rounded-xl bg-cyan-500 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{isLoading ? "Checking..." : "Ask"}</span>
            </Button>
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Responses */}
          <div aria-live="polite" className="space-y-3">
            {entries.map((entry) => (
              <div
                key={entry.id}
                data-testid="clarifier-response-card"
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-cyan-300">{entry.question}</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-950/50 px-2 py-0.5 text-[10px] font-medium text-cyan-300">
                    <Sparkles className="h-3 w-3" />
                    {getSourceBadgeLabel(entry.source, entry.cached)}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-100">{entry.answer}</p>
              </div>
            ))}
          </div>

          {/* Persistent Hub Advocate Escalation Lever */}
          <div className="space-y-3 border-t border-slate-800/80 pt-3">
            <button
              type="button"
              onClick={handleToggleAdvocate}
              aria-expanded={isAdvocateOpen}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-200 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
            >
              <span className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-amber-400" />
                <span>Still confused? Ask your local advocate</span>
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-amber-400 transition-transform duration-200",
                  isAdvocateOpen && "rotate-180"
                )}
              />
            </button>

            {isAdvocateOpen && (
              <div
                data-testid="hub-advocate-panel"
                className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 text-xs"
              >
                <p className="text-slate-100">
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
                  className="resize-none border-slate-800 bg-slate-950/70 text-xs text-slate-100"
                />
                <p className="text-[11px] text-slate-300">
                  For your privacy, your question is never placed in the URL. Copy it first, then open the Hub Advocate Concierge.
                </p>
                {copyState === "copied" && (
                  <p role="status" className="text-[11px] font-medium text-emerald-300">
                    Question copied — paste it into the Hub Advocate Concierge.
                  </p>
                )}
                {copyState === "manual" && (
                  <div role="alert" className="space-y-1.5 rounded-lg border border-amber-500/40 bg-slate-950/80 p-2.5">
                    <p className="text-[11px] font-medium text-amber-200">
                      Clipboard access is unavailable. Select and copy the text below manually (Ctrl/Cmd+C), then paste it into the Hub Advocate Concierge.
                    </p>
                    <input
                      type="text"
                      readOnly
                      value={handoffText}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Full advocate handoff text to copy manually"
                      data-testid="hub-advocate-manual-copy"
                      className="min-h-[44px] w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleCopyHandoff()}
                    className="min-h-[44px] flex-1 cursor-pointer rounded-lg border-amber-500/40 bg-slate-950/70 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    Copy Question
                  </Button>
                  <a
                    href={conciergeHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
                  >
                    <span>Open Hub Advocate Concierge</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-950" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
