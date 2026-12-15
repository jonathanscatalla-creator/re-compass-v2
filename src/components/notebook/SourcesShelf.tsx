"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Upload,
  Link2,
  ExternalLink,
  Trash2,
  Loader2,
  BookMarked,
  CheckSquare,
  X,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import { SOURCE_CATEGORIES } from "@/data/sources/manifest";
import type { RegulatorySource } from "@/lib/types";

interface SourcesShelfProps {
  highlightedSourceId?: string | null;
}

export function SourcesShelf({ highlightedSourceId }: SourcesShelfProps) {
  const { sources, addSource, removeSource, selectedSourceIds, toggleSourceSelection, selectSourceOnly } =
    useAppState();

  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());

  const filteredSources = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sources.filter((s) => {
      if (activeCategory !== "all" && s.category !== activeCategory) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.shortCode.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [sources, query, activeCategory]);

  // When a citation is clicked in Aura Chat, reveal the source if hidden by filters and scroll to it
  useEffect(() => {
    if (!highlightedSourceId) return;
    const elNow = cardRefs.current.get(highlightedSourceId);
    if (!elNow) {
      setQuery("");
      setActiveCategory("all");
    }
    const timer = window.setTimeout(() => {
      const el = cardRefs.current.get(highlightedSourceId);
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [highlightedSourceId]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/sources/parse", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      const newSource: RegulatorySource = {
        id: `upload-${Date.now()}`,
        title: data.filename,
        shortCode: `Session File`,
        category: "uploaded_session",
        categoryLabel: "Uploaded Session Files",
        jurisdiction: "Temporary Session",
        year: "2026",
        summary: data.summary,
        content: data.content,
        isTemporary: true,
      };
      addSource(newSource, true);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to parse file.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFetchUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    setUploadError(null);
    try {
      const res = await fetch("/api/sources/fetch-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim(), title: urlTitle.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch URL");

      const newSource: RegulatorySource = {
        id: `url-${Date.now()}`,
        title: data.title,
        shortCode: "External URL",
        category: "external_url",
        categoryLabel: "Added Regulatory URLs",
        jurisdiction: "Web Source",
        year: "2026",
        summary: data.summary,
        sourceUrl: data.url,
        content: data.content,
        isTemporary: true,
      };
      addSource(newSource, true);
      setUrlInput("");
      setUrlTitle("");
      setShowUrlModal(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to fetch URL.");
    } finally {
      setFetchingUrl(false);
    }
  };

  return (
    <aside className="flex h-full flex-col bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-[#006D77] dark:text-[#1496A3]" />
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">Sources</h2>
          </div>
          <span className="rounded-full bg-[#006D77]/12 px-2 py-0.5 text-[11px] font-semibold text-[#006D77] dark:bg-[#1496A3]/20 dark:text-[#1496A3]">
            {selectedSourceIds.length} active
          </span>
        </div>

        {/* Upload + Add URL buttons (Gemini Notebook style) */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#006D77] disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-[#006D77]" />}
            Upload PDF/TXT
          </button>

          <button
            type="button"
            onClick={() => setShowUrlModal((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#006D77]"
          >
            <Link2 className="h-3.5 w-3.5 text-[#006D77]" />
            Add URL
          </button>
        </div>

        {showUrlModal && (
          <form onSubmit={handleFetchUrl} className="mt-2.5 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
              <span>Ingest Regulatory URL</span>
              <button type="button" onClick={() => setShowUrlModal(false)}>
                <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Optional title (e.g. DENR DAO 2024-05)"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[#006D77]"
            />
            <input
              type="url"
              required
              placeholder="https://..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs outline-none focus:border-[#006D77]"
            />
            <button
              type="submit"
              disabled={fetchingUrl}
              className="w-full rounded-lg bg-[#006D77] py-1.5 text-xs font-semibold text-white hover:bg-[#00565E] disabled:opacity-50"
            >
              {fetchingUrl ? "Fetching & Extracting…" : "Add to Sources"}
            </button>
          </form>
        )}

        {uploadError && (
          <p className="mt-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300">
            {uploadError}
          </p>
        )}

        {/* Search + Category Filter */}
        <div className="mt-3 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${sources.length} PH laws, orders & dossiers…`}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[#006D77]"
            />
          </div>
          <select
            aria-label="Filter sources by category"
            value={activeCategory}
            onChange={(e) => setActiveCategory(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#006D77]"
          >
            <option value="all">All Categories ({sources.length})</option>
            {SOURCE_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
            <option value="uploaded_session">Uploaded Session Files</option>
            <option value="external_url">Added Regulatory URLs</option>
          </select>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>Showing {filteredSources.length} sources</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                selectSourceOnly(
                  Array.from(new Set([...selectedSourceIds, ...filteredSources.map((s) => s.id)]))
                )
              }
              className="font-medium text-[#006D77] hover:underline"
            >
              Select all
            </button>
            {selectedSourceIds.length > 0 && (
              <button
                type="button"
                onClick={() => selectSourceOnly([])}
                className="font-medium text-[var(--text-secondary)] hover:text-red-600"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Sources List */}
      <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {filteredSources.map((src) => {
          const checked = selectedSourceIds.includes(src.id);
          const highlighted = highlightedSourceId === src.id;

          return (
            <div
              key={src.id}
              ref={(el) => {
                cardRefs.current.set(src.id, el);
              }}
              className={`group rounded-xl border p-2.5 transition ${
                highlighted
                  ? "border-[#006D77] bg-[#006D77]/12 ring-1 ring-[#006D77]"
                  : checked
                  ? "border-[#006D77]/50 bg-[var(--bg-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)]/60 hover:border-[#006D77]/40"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSourceSelection(src.id)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#006D77]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-tertiary)] px-1.5 py-0.5 text-[10px] font-semibold text-[#006D77] dark:text-[#1496A3]">
                      {checked && <CheckSquare className="h-2.5 w-2.5" />}
                      {src.shortCode}
                    </span>
                    <div className="flex items-center gap-1">
                      {src.sourceUrl && (
                        <a
                          href={src.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open official source URL"
                          className="text-[var(--text-secondary)] hover:text-[#006D77]"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {src.isTemporary && (
                        <button
                          type="button"
                          onClick={() => removeSource(src.id)}
                          title="Remove session source"
                          className="text-[var(--text-secondary)] hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs font-semibold leading-snug text-[var(--text-primary)]">
                    {src.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {src.summary}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
