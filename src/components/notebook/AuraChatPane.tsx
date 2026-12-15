"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  AlertOctagon,
  Info,
  BookOpen,
  X,
  Loader2,
  MapPin,
  Copy,
  Check,
  MessageSquarePlus,
  RotateCcw,
  Square,
  FileCheck2,
  FlaskConical,
  RefreshCw,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import type { AuraCitation, ChatMessage, RegulatorySource } from "@/lib/types";

interface AuraChatPaneProps {
  onHighlightSource: (sourceId: string) => void;
}

/**
 * Generates contextual starter prompts grounded in whichever sources the user currently selected.
 */
function buildStarterPrompts(activeSources: RegulatorySource[]): string[] {
  if (activeSources.length === 0) return [];

  if (activeSources.length === 1) {
    const [only] = activeSources;
    return [
      `Summarize the key compliance obligations and thresholds established in ${only.shortCode} (${only.title}).`,
      `What siting restrictions, permits, or community consent steps does ${only.shortCode} require?`,
      `Which agencies hold primary enforcement authority under ${only.shortCode}, and what practical next steps apply?`,
    ];
  }

  const first = activeSources[0];
  const second = activeSources[1];
  const uploaded = activeSources.find((s) => s.isTemporary);

  const prompts: string[] = [
    `Compare how ${first.shortCode} and ${second.shortCode} interact on upstream renewable energy siting and safeguards.`,
    `Across my ${activeSources.length} selected sources, what mandatory permits, consultations, or no-go exclusions apply?`,
  ];

  if (uploaded) {
    prompts.push(
      `How does "${uploaded.title}" align or conflict with the other selected regulatory sources?`
    );
  } else {
    const codes = activeSources
      .slice(0, 3)
      .map((s) => s.shortCode)
      .join(", ");
    prompts.push(
      `Provide a step-by-step upstream screening checklist grounded strictly in ${codes}${
        activeSources.length > 3 ? ` and ${activeSources.length - 3} more` : ""
      }.`
    );
  }

  return prompts;
}

/**
 * Renders Gemini Notebook-style prose: bold lead-ins, bullet points, headings,
 * and inline clickable citation buttons [1], [2].
 */
function NotebookProse({
  markdown,
  citations,
  onHighlightSource,
}: {
  markdown: string;
  citations: AuraCitation[];
  onHighlightSource: (sourceId: string) => void;
}) {
  const citeByIndex = new Map(citations.map((c) => [c.index, c]));

  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\[\d+\])/g);
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      const citeMatch = part.match(/^\[(\d+)\]$/);
      if (citeMatch) {
        const num = Number(citeMatch[1]);
        const target = citeByIndex.get(num);
        return (
          <button
            key={`${keyPrefix}-c-${idx}`}
            type="button"
            disabled={!target}
            onClick={() => target && onHighlightSource(target.sourceId)}
            title={target ? `${target.shortCode}: ${target.sourceTitle}` : `Source ${num}`}
            className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-[#E5F0F6] px-1 align-super text-[10px] font-bold text-[#015193] transition hover:bg-[#015193] hover:text-[#FDF8F0] disabled:opacity-45 dark:bg-[#1E344D] dark:text-[#87B9CF] dark:hover:bg-[#004FFF]"
          >
            {num}
          </button>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
    });
  };

  const lines = markdown.split("\n");
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (idx: number) => {
    if (!bulletBuffer.length) return;
    blocks.push(
      <ul
        key={`ul-${idx}`}
        className="my-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-primary)]"
      >
        {bulletBuffer.map((b, j) => (
          <li key={j}>{renderInline(b, `li-${idx}-${j}`)}</li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushBullets(idx);
      return;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      bulletBuffer.push(trimmed.replace(/^[-*•]\s+/, ""));
      return;
    }
    flushBullets(idx);
    if (/^#{1,3}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h4 key={`h-${idx}`} className="mt-3 mb-1 font-display text-sm font-bold text-[var(--text-primary)]">
          {renderInline(headingText, `h-${idx}`)}
        </h4>
      );
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="my-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
        {renderInline(trimmed, `p-${idx}`)}
      </p>
    );
  });
  flushBullets(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
}

export function AuraChatPane({ onHighlightSource }: AuraChatPaneProps) {
  const {
    sources,
    selectedSourceIds,
    lens,
    language,
    activeScreening,
    setActiveScreening,
    chatMessages: messages,
    setChatMessages: setMessages,
    auraMode,
    setAuraMode,
  } = useAppState();

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const checkAuraStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const res = await fetch("/api/aura/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { hasApiKey?: boolean };
      if (typeof data.hasApiKey === "boolean") {
        setHasApiKey(data.hasApiKey);
      }
    } catch {
      // Fall back quietly; /api/aura/chat handles Demo Simulation automatically if key is absent
      setHasApiKey((prev) => (prev === null ? false : prev));
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    checkAuraStatus();
  }, [checkAuraStatus]);

  const effectiveMode: "live" | "demo" =
    auraMode === "demo"
      ? "demo"
      : auraMode === "live"
      ? hasApiKey === false
        ? "demo"
        : "live"
      : hasApiKey === true
      ? "live"
      : "demo";

  const activeSources = useMemo(
    () => sources.filter((s) => selectedSourceIds.includes(s.id)),
    [sources, selectedSourceIds]
  );

  const starterPrompts = useMemo(() => buildStarterPrompts(activeSources), [activeSources]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // Auto-resize textarea up to 4 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [input]);

  // Clean up any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const cancelGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setSending(false);
  };

  const sendMessage = async (textToSend: string, priorMessages?: ChatMessage[]) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || activeSources.length === 0) return;

    const baseHistory = priorMessages ?? messages;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      timestamp: new Date().toISOString(),
      text: trimmed,
      attachedScreening: activeScreening,
    };

    const nextMessages = [...baseHistory, userMsg];
    setMessages(nextMessages);
    setInput("");
    setSending(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const cleanHistory = baseHistory
        .filter((m) => !m.error && (m.structured?.answerMarkdown || m.text.trim()))
        .map((m) => ({
          role: m.role,
          text: m.structured?.answerMarkdown || m.text,
        }));

      const res = await fetch("/api/aura/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          history: cleanHistory,
          sources: activeSources,
          lens,
          language,
          screening: activeScreening,
          mode: auraMode,
        }),
      });

      const rawBody = await res.text();
      let data: {
        structured?: ChatMessage["structured"];
        groundedSourceCount?: number;
        groundedSourceCodes?: string[];
        mode?: "live" | "demo";
        hasApiKey?: boolean;
        error?: string;
      } = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = { error: rawBody.slice(0, 300) || `Server returned HTTP ${res.status}.` };
      }
      if (!res.ok) {
        throw new Error(data.error || `Aura could not complete the request (HTTP ${res.status}).`);
      }

      if (typeof data.hasApiKey === "boolean") {
        setHasApiKey(data.hasApiKey);
      }

      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        timestamp: new Date().toISOString(),
        text: data.structured?.answerMarkdown || "",
        structured: data.structured,
        groundedSourceCount:
          typeof data.groundedSourceCount === "number"
            ? data.groundedSourceCount
            : activeSources.length,
        groundedSourceCodes: Array.isArray(data.groundedSourceCodes)
          ? data.groundedSourceCodes
          : activeSources.map((s) => s.shortCode),
        responseMode: data.mode ?? effectiveMode,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            timestamp: new Date().toISOString(),
            text: "",
            error: "Generation stopped.",
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            timestamp: new Date().toISOString(),
            text: "",
            error: err instanceof Error ? err.message : "Failed to reach Aura.",
          },
        ]);
      }
    } finally {
      abortControllerRef.current = null;
      setSending(false);
    }
  };

  const handleRetryError = (errorIndex: number) => {
    if (sending || activeSources.length === 0) return;
    // Find the user message right before the error
    let userIdx = errorIndex - 1;
    while (userIdx >= 0 && messages[userIdx].role !== "user") {
      userIdx -= 1;
    }
    if (userIdx < 0) return;
    const retryPrompt = messages[userIdx].text;
    const trimmedHistory = messages.slice(0, userIdx);
    sendMessage(retryPrompt, trimmedHistory);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleCopyReply = (msg: ChatMessage) => {
    const content = msg.structured?.answerMarkdown || msg.text;
    navigator.clipboard.writeText(content);
    setCopiedMsgId(msg.id);
    setTimeout(() => setCopiedMsgId(null), 1600);
  };

  return (
    <section className="flex h-full flex-col bg-[var(--bg-surface)]">
      {/* Chat Header */}
      <div className="border-b border-[var(--border-subtle)] px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E5F0F6] text-[#015193] dark:bg-[#1E344D] dark:text-[#87B9CF]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">Aura Chat</h2>
                {effectiveMode === "demo" && (
                  <span
                    title={
                      hasApiKey === false
                        ? "Auto Demo Simulation active (no GEMINI_API_KEY configured). Answers remain strictly grounded in your checked sources."
                        : "Demo Simulation mode enabled. Switch back to Live API anytime."
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[#A67A41]/35 bg-[#A67A41]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#8C622B] dark:border-[#F39C4B]/35 dark:bg-[#F39C4B]/10 dark:text-[#F39C4B]"
                  >
                    <FlaskConical className="h-2.5 w-2.5" />
                    Demo Simulation
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Grounded exclusively in {activeSources.length} selected source
                {activeSources.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasApiKey === true ? (
              <div
                className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5 text-[10px] font-semibold"
                role="group"
                aria-label="Aura execution mode"
              >
                <button
                  type="button"
                  onClick={() => setAuraMode("live")}
                  className={`rounded px-2 py-0.5 transition ${
                    effectiveMode === "live"
                      ? "bg-[#015193] text-[#FDF8F0] dark:bg-[#004FFF]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Live API
                </button>
                <button
                  type="button"
                  onClick={() => setAuraMode("demo")}
                  className={`rounded px-2 py-0.5 transition ${
                    effectiveMode === "demo"
                      ? "bg-[#A67A41] text-[#FDF8F0] dark:bg-[#B8843F]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Demo Sim
                </button>
              </div>
            ) : hasApiKey === false ? (
              <button
                type="button"
                onClick={checkAuraStatus}
                disabled={checkingStatus}
                title="Re-check if GEMINI_API_KEY has been configured"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] transition hover:border-[#015193] hover:text-[var(--text-primary)] disabled:opacity-50 dark:hover:border-[#87B9CF]"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${checkingStatus ? "animate-spin" : ""}`} />
                Check API
              </button>
            ) : null}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  cancelGeneration();
                  setMessages([]);
                }}
                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
              >
                New chat
              </button>
            )}
          </div>
        </div>

        {/* Active Grounding Scope Strip */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--border-subtle)]/70 pt-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
            <FileCheck2 className="h-3 w-3 text-[#015193] dark:text-[#87B9CF]" />
            Grounding scope:
          </span>
          {activeSources.length === 0 ? (
            <span className="text-[#A67A41] dark:text-[#F39C4B]">
              No sources selected — check at least 1 document in Sources to ask Aura.
            </span>
          ) : (
            <>
              {activeSources.slice(0, 5).map((src, idx) => (
                <React.Fragment key={src.id}>
                  <button
                    type="button"
                    onClick={() => onHighlightSource(src.id)}
                    title={src.title}
                    className="font-semibold text-[#015193] hover:underline dark:text-[#87B9CF]"
                  >
                    {src.shortCode}
                  </button>
                  {idx < Math.min(activeSources.length, 5) - 1 && (
                    <span className="text-[var(--border-subtle)]">/</span>
                  )}
                </React.Fragment>
              ))}
              {activeSources.length > 5 && (
                <span className="text-[var(--text-secondary)]">
                  +{activeSources.length - 5} more
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Attached Horizon Spatial Screening Context */}
      {activeScreening && (
        <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#015193]/35 bg-[#E5F0F6] px-3.5 py-2 text-xs dark:border-[#87B9CF]/35 dark:bg-[#1E344D]">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
            <span>
              <strong>Horizon Screening Attached:</strong> {activeScreening.verdict} ·{" "}
              {activeScreening.geometryType === "Polygon" ? `${activeScreening.areaHa} ha` : "Point Pin"} (
              {activeScreening.findings.length} overlap{activeScreening.findings.length === 1 ? "" : "s"})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreening(null)}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            title="Detach screening context"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E5F0F6] text-[#015193] dark:bg-[#1E344D] dark:text-[#87B9CF]">
              <BookOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-display text-xl font-bold text-[var(--text-primary)]">
              RE Compass Regulatory Notebook
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-body)]">
              {activeSources.length > 0 ? (
                <>
                  Aura will answer strictly from your{" "}
                  <strong className="text-[var(--text-primary)]">
                    {activeSources.length} checked source{activeSources.length === 1 ? "" : "s"}
                  </strong>{" "}
                  with clickable inline citations back to each document.
                </>
              ) : (
                <>
                  Check one or more regulatory laws, dossiers, or uploaded files in the Sources panel on
                  the left to start a grounded conversation with Aura.
                </>
              )}
            </p>

            {starterPrompts.length > 0 && (
              <div className="mt-6 w-full space-y-2 text-left">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[#015193] hover:text-[#015193] dark:hover:border-[#87B9CF] dark:hover:text-[#87B9CF]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg, msgIdx) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "user" ? (
                <div className="max-w-[82%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#015193] px-4 py-2.5 text-sm text-[#FDF8F0] shadow-sm dark:bg-[#004FFF]">
                  {msg.text}
                </div>
              ) : msg.error ? (
                <div className="max-w-[92%] space-y-2 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300">
                  <div>
                    <strong>Aura Error:</strong> {msg.error}
                  </div>
                  <button
                    type="button"
                    disabled={sending || activeSources.length === 0}
                    onClick={() => handleRetryError(msgIdx)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-500/10 disabled:opacity-50 dark:text-red-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry with {activeSources.length} selected source
                    {activeSources.length === 1 ? "" : "s"}
                  </button>
                </div>
              ) : msg.structured ? (
                <div className="w-full space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/65 p-4">
                  {/* Visual Summary Card */}
                  {(() => {
                    const tone = msg.structured.visualSummary.verdictTone;
                    const toneCls =
                      tone === "no_go"
                        ? "border-red-600/35 bg-red-600/10 text-red-800 dark:text-red-200"
                        : tone === "conditional"
                        ? "border-amber-500/40 bg-amber-500/12 text-amber-900 dark:text-amber-200"
                        : tone === "low_conflict"
                        ? "border-[#5EA031]/35 bg-[#5EA031]/10 text-[#3B6B1E] dark:text-[#9DD478]"
                        : "border-[#015193]/35 bg-[#E5F0F6] text-[var(--text-primary)] dark:border-[#87B9CF]/35 dark:bg-[#1E344D]";
                    const Icon =
                      tone === "no_go"
                        ? AlertOctagon
                        : tone === "conditional"
                        ? AlertTriangle
                        : tone === "low_conflict"
                        ? ShieldCheck
                        : Info;

                    return (
                      <div className={`rounded-xl border p-3.5 ${toneCls}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-display text-sm font-bold">
                            <Icon className="h-4 w-4 shrink-0" />
                            {msg.structured.visualSummary.verdictLabel}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyReply(msg)}
                            title="Copy response"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="h-3.5 w-3.5 text-[#5EA031]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                          <div className="rounded-lg bg-[var(--bg-surface)]/90 p-2.5 text-[var(--text-primary)]">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                              Local &amp; Ecological Reality
                            </div>
                            <p className="mt-1 leading-relaxed text-[var(--text-body)]">
                              {msg.structured.visualSummary.localEcologicalReality}
                            </p>
                          </div>
                          <div className="rounded-lg bg-[var(--bg-surface)]/90 p-2.5 text-[var(--text-primary)]">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#015193] dark:text-[#87B9CF]">
                              Practical Next Step
                            </div>
                            <p className="mt-1 leading-relaxed text-[var(--text-body)]">
                              {msg.structured.visualSummary.practicalNextStep}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Interpretive Warning Banner */}
                  {msg.structured.multiFrameworkSynthesis && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#A67A41]/40 bg-[#A67A41]/10 px-3 py-2 text-[11px] text-[#564A31] dark:text-[#E5C18D]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E67E22]" />
                      <span>
                        <strong>Multi-Framework Synthesis Notice:</strong> Synthesized across{" "}
                        {msg.structured.frameworksReferenced.join(", ") || "multiple policy frameworks"}. Confirm
                        agency-specific precedence with DENR, DOE, NCIP, BFAR, or your host LGU.
                      </span>
                    </div>
                  )}

                  {/* Formatted Prose with Inline Clickable Citation Badges */}
                  <NotebookProse
                    markdown={msg.structured.answerMarkdown}
                    citations={msg.structured.citations}
                    onHighlightSource={onHighlightSource}
                  />

                  {/* Expandable Accordion for Grounded Legal Citations & Excerpts */}
                  {msg.structured.citations.length > 0 && (
                    <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs">
                      <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
                        Grounded Citations &amp; Source Excerpts ({msg.structured.citations.length})
                      </summary>
                      <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                        {msg.structured.citations.map((c) => (
                          <div key={`det-${c.sourceId}-${c.index}`} className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() => onHighlightSource(c.sourceId)}
                              className="text-left font-semibold text-[#015193] hover:underline dark:text-[#87B9CF]"
                            >
                              [{c.index}] {c.shortCode} — {c.sourceTitle}
                            </button>
                            <p className="leading-relaxed text-[var(--text-secondary)]">{c.excerpt}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {/* Grounding Metadata Footer */}
                  <div className="space-y-1 border-t border-[var(--border-subtle)]/70 pt-2 text-[11px] text-[var(--text-secondary)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <FileCheck2 className="h-3 w-3 text-[#015193] dark:text-[#87B9CF]" />
                        Grounded in {msg.groundedSourceCount ?? msg.structured.citations.length} selected source
                        {(msg.groundedSourceCount ?? msg.structured.citations.length) === 1 ? "" : "s"}
                        {msg.responseMode === "demo" ? (
                          <span className="rounded border border-[#A67A41]/30 bg-[#A67A41]/10 px-1.5 py-0.2 text-[10px] font-semibold text-[#8C622B] dark:text-[#F39C4B]">
                            Demo Simulation
                          </span>
                        ) : msg.responseMode === "live" ? (
                          <span className="rounded border border-[#015193]/25 bg-[#E5F0F6] px-1.5 py-0.2 text-[10px] font-semibold text-[#015193] dark:bg-[#1E344D] dark:text-[#87B9CF]">
                            Live Gemini
                          </span>
                        ) : null}
                      </span>
                      {msg.structured.citations.length > 0 && (
                        <span>Click any [n] citation to jump to that source</span>
                      )}
                    </div>
                    <p className="text-[10px] leading-snug text-[var(--text-secondary)]">
                      Indicative upstream decision support only — not a statutory determination, DENR ECC,
                      PAMB clearance, or NCIP Living Consent (FPIC).
                    </p>
                  </div>

                  {/* Follow-Up Question Buttons */}
                  {msg.structured.followUpQuestions && msg.structured.followUpQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.structured.followUpQuestions.map((fq, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={sending || activeSources.length === 0}
                          onClick={() => sendMessage(fq)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-left text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[#015193] hover:text-[#015193] disabled:opacity-50 dark:hover:border-[#87B9CF] dark:hover:text-[#87B9CF]"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#015193] dark:text-[#87B9CF]" />
              <span>
                Aura is grounding a response across {activeSources.length} selected source
                {activeSources.length === 1 ? "" : "s"}…
              </span>
            </div>
            <button
              type="button"
              onClick={cancelGeneration}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Multi-line Chat Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 focus-within:border-[#015193] dark:focus-within:border-[#87B9CF]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              activeSources.length === 0
                ? "Select at least 1 source on the left to ask Aura…"
                : `Ask Aura about your ${activeSources.length} selected source${
                    activeSources.length === 1 ? "" : "s"
                  }… (Enter to send, Shift+Enter for newline)`
            }
            disabled={sending || activeSources.length === 0}
            className="max-h-28 flex-1 resize-none bg-transparent py-1 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] disabled:opacity-50"
          />
          {sending ? (
            <button
              type="button"
              onClick={cancelGeneration}
              aria-label="Stop generating"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-600/15 text-red-700 transition hover:bg-red-600 hover:text-white dark:text-red-300"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || activeSources.length === 0}
              aria-label="Send message to Aura"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#015193] text-[#FDF8F0] transition hover:bg-[#013F75] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#004FFF] dark:hover:bg-[#0040D4]"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
