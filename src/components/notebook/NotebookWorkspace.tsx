"use client";

import React, { useState } from "react";
import { SourcesShelf } from "@/components/notebook/SourcesShelf";
import { AuraChatPane } from "@/components/notebook/AuraChatPane";
import { StudioPane } from "@/components/notebook/StudioPane";

export function NotebookWorkspace() {
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(null);

  const handleHighlightSource = (sourceId: string) => {
    setHighlightedSourceId(sourceId);
    setTimeout(() => setHighlightedSourceId(null), 3500);
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] w-full flex-row gap-3 overflow-x-auto overflow-y-hidden bg-[#F0F4F9] p-3 dark:bg-[#131516]">
      <div className="h-full w-[26%] min-w-[240px] max-w-[320px] shrink-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-sm">
        <SourcesShelf highlightedSourceId={highlightedSourceId} />
      </div>
      <div className="h-full min-w-[320px] flex-1 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-sm">
        <AuraChatPane onHighlightSource={handleHighlightSource} />
      </div>
      <div className="h-full w-[28%] min-w-[260px] max-w-[360px] shrink-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-sm">
        <StudioPane />
      </div>
    </div>
  );
}
