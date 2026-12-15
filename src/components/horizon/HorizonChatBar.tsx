"use client";

import React, { useState } from "react";
import { Send, Sparkles, X, MapPin, RotateCcw } from "lucide-react";
import type { HorizonQueryResult } from "@/lib/spatial/horizonQuery";

interface HorizonChatBarProps {
  result: HorizonQueryResult | null;
  onSubmitQuery: (query: string) => void;
  onClearResult: () => void;
  onFocusPlant: (lng: number, lat: number) => void;
}

const EXAMPLE_QUERIES = [
  "Show operational coal plants in Bataan",
  "How many solar plants in Visayas?",
  "Off-grid SPUG plants in Palawan",
  "Wind plants in Luzon",
];

export function HorizonChatBar({
  result,
  onSubmitQuery,
  onClearResult,
  onFocusPlant,
}: HorizonChatBarProps) {
  const [input, setInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSubmitQuery(input.trim());
    setInput("");
  };

  return (
    <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 flex w-[560px] max-w-[92vw] -translate-x-1/2 flex-col gap-2">
      {/* Answer Card when a spatial query has been run */}
      {result && (
        <div className="pointer-events-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/97 p-3.5 shadow-2xl backdrop-blur">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#015193]/12 text-[#015193] dark:bg-[#87B9CF]/20 dark:text-[#87B9CF]">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Query: &ldquo;{result.query}&rdquo;
                </p>
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--text-primary)]">
                  {result.answer}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearResult}
              title="Clear Horizon query highlight"
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {result.appliedFilters.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {result.appliedFilters.map((f) => (
                <span
                  key={f}
                  className="rounded-full bg-[#015193]/10 px-2 py-0.5 text-[10px] font-semibold text-[#015193] dark:bg-[#87B9CF]/20 dark:text-[#87B9CF]"
                >
                  {f}
                </span>
              ))}
              <button
                type="button"
                onClick={onClearResult}
                className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[#015193]"
              >
                <RotateCcw className="h-2.5 w-2.5" /> Reset map filter
              </button>
            </div>
          )}

          {result.topMatches.length > 0 && (
            <div className="mt-2.5 max-h-36 space-y-1 overflow-y-auto border-t border-[var(--border-subtle)] pt-2">
              {result.topMatches.map((m) => (
                <button
                  key={m.plantCode + m.facilityName}
                  type="button"
                  onClick={() => onFocusPlant(m.coordinates[0], m.coordinates[1])}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition hover:bg-[var(--bg-secondary)]"
                >
                  <span className="flex items-center gap-1.5 truncate font-medium text-[var(--text-primary)]">
                    <MapPin className="h-3 w-3 shrink-0 text-[#015193]" />
                    <span className="truncate">{m.facilityName}</span>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      ({m.municipality ? `${m.municipality}, ` : ""}{m.province})
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-[#015193] dark:text-[#87B9CF]">
                    {m.installedMw > 0 ? `${m.installedMw} MW` : m.fuelType}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Example Chips (shown when no active result) */}
      {!result && (
        <div className="pointer-events-auto flex flex-wrap justify-center gap-1.5">
          {EXAMPLE_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onSubmitQuery(q)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)]/90 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur transition hover:border-[#015193] hover:text-[#015193]"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Clean Chat Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/96 px-3.5 py-2 shadow-xl backdrop-blur focus-within:border-[#015193]"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask Horizon (e.g. "Show operational coal plants in Bataan")…'
          className="flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] sm:text-sm"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          aria-label="Run Horizon spatial query"
          className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#015193] text-white transition hover:bg-[#013F75] disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
