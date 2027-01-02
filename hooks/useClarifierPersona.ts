"use client"

import { useSyncExternalStore, useCallback } from "react"
import {
  CLARIFIER_PERSONA_STORAGE_KEY,
  DEFAULT_CLARIFIER_PERSONA,
  normalizeClarifierPersona,
  type ClarifierPersona,
} from "@/lib/valerie/pollClarifier"

const PERSONA_CHANGE_EVENT = "valerie:clarifier-persona-change"

let memoryPersona: ClarifierPersona | null = null
let storageWriteFailed = false

/**
 * Resets the in-memory persona fallback (used in unit tests).
 */
export function resetClarifierPersonaMemoryFallback(): void {
  memoryPersona = null
  storageWriteFailed = false
}

function readStoredPersona(): ClarifierPersona {
  if (typeof window === "undefined") {
    return DEFAULT_CLARIFIER_PERSONA
  }
  if (storageWriteFailed && memoryPersona !== null) {
    return memoryPersona
  }
  try {
    const raw = window.localStorage.getItem(CLARIFIER_PERSONA_STORAGE_KEY)
    return normalizeClarifierPersona(raw) ?? DEFAULT_CLARIFIER_PERSONA
  } catch {
    return memoryPersona ?? DEFAULT_CLARIFIER_PERSONA
  }
}

function getServerSnapshot(): ClarifierPersona {
  return DEFAULT_CLARIFIER_PERSONA
}

function subscribePersona(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {}
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === CLARIFIER_PERSONA_STORAGE_KEY || event.key === null) {
      storageWriteFailed = false
      memoryPersona = null
      callback()
    }
  }

  window.addEventListener("storage", handleStorage)
  window.addEventListener(PERSONA_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", handleStorage)
    window.removeEventListener(PERSONA_CHANGE_EVENT, callback)
  }
}

/**
 * Syncs the citizen's preferred clarifier assistant (Clarence | Clarise)
 * to localStorage and across mounted PollClarifierDrawer instances / tabs.
 * Falls back to an in-memory store when storage is blocked, and defaults to
 * Clarence during SSR via useSyncExternalStore to avoid hydration mismatches.
 */
export function useClarifierPersona(): [ClarifierPersona, (next: ClarifierPersona) => void] {
  const persona = useSyncExternalStore(
    subscribePersona,
    readStoredPersona,
    getServerSnapshot
  )

  const setPersona = useCallback((next: ClarifierPersona) => {
    memoryPersona = next
    if (typeof window === "undefined") return
    try {
      window.localStorage.setItem(CLARIFIER_PERSONA_STORAGE_KEY, next)
      storageWriteFailed = false
    } catch {
      storageWriteFailed = true
    }
    window.dispatchEvent(new Event(PERSONA_CHANGE_EVENT))
  }, [])

  return [persona, setPersona]
}
