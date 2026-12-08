"use client";

import type { ActiveTermDefinition } from "@/hooks/useCachedTermDefinitions";

interface CachedTermCalloutProps {
  activeTerm: ActiveTermDefinition | null;
  onClose: () => void;
}

/**
 * Displays the inspected definition banner beneath the poll proposition.
 */
export function CachedTermCallout({
  activeTerm,
  onClose,
}: CachedTermCalloutProps) {
  if (!activeTerm) return null;

  return (
    <div
      data-testid="active-term-definition"
      className="mt-2 p-2.5 rounded-lg bg-slate-900 border border-cyan-800/60 text-xs text-slate-200 flex items-start justify-between gap-3"
    >
      <div>
        <span className="font-mono font-bold text-cyan-400 mr-1.5">
          {activeTerm.word}:
        </span>
        <span>{activeTerm.text}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close term definition"
        className="text-slate-400 hover:text-white text-[11px] font-mono cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
}
