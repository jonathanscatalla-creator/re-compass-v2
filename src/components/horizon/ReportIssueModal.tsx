"use client";

import React, { useState } from "react";
import {
  X,
  Flag,
  Copy,
  Check,
  Search,
  Mail,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Ticket,
  Clock,
} from "lucide-react";
import { useAppState } from "@/context/AppStateContext";
import type { SelectedMapFeature } from "@/components/horizon/FeatureInfoCard";
import {
  REPORT_DISPOSITION_LABELS,
  REPORT_ISSUE_TYPE_LABELS,
  REPORT_ISSUE_TYPE_OPTIONS,
  REPORT_STATUS_LABELS,
  type ReportIssueType,
  type ReportStatus,
} from "@/lib/reports/constants";
import type { CreateReportResult, PublicTicketView } from "@/services/reportService";

interface ReportIssueModalProps {
  feature?: SelectedMapFeature | null;
  initialTab?: "submit" | "lookup";
  defaultReporterTier?: string;
  onClose: () => void;
}

function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case "resolved":
      return "border-emerald-600/30 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300";
    case "in_review":
      return "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300";
    case "dismissed":
      return "border-slate-500/30 bg-slate-500/12 text-slate-700 dark:text-slate-300";
    default:
      return "border-[#015193]/35 bg-[#015193]/12 text-[#015193] dark:text-[#7DD3DC]";
  }
}

export function ReportIssueModal({
  feature,
  initialTab = "submit",
  defaultReporterTier = "tier1_public",
  onClose,
}: ReportIssueModalProps) {
  const { getAuthHeaders } = useAppState();
  const [activeTab, setActiveTab] = useState<"submit" | "lookup">(
    feature ? initialTab : "lookup"
  );

  // Report form state
  const [issueType, setIssueType] = useState<ReportIssueType>("inaccurate_info");
  const [affectedFields, setAffectedFields] = useState("");
  const [description, setDescription] = useState("");
  const [evidenceSource, setEvidenceSource] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<CreateReportResult | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  // Ticket status lookup state
  const [lookupInput, setLookupInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookedUpTicket, setLookedUpTicket] = useState<PublicTicketView | null>(null);

  const handleCopyTicket = async (ticketNumber: string) => {
    try {
      await navigator.clipboard.writeText(ticketNumber);
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2400);
    } catch {
      // Fallback: ignore clipboard API failures in restricted contexts
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feature) return;
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          layerId: feature.layerId || "",
          layerName: feature.layerName || feature.badge,
          featureKey: feature.featureKey || feature.plantId || "",
          featureTitle: feature.title,
          featureKind: feature.kind,
          coordinates: feature.coordinates,
          issueType,
          affectedFields,
          description,
          evidenceSource,
          reporterName,
          reporterEmail,
          reporterTier: defaultReporterTier,
        }),
      });

      const data = (await res.json()) as CreateReportResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not submit your report.");
      }

      setSubmittedResult(data);
      setLookupInput(data.report.ticketNumber);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not submit your report.");
    } finally {
      setSubmitting(false);
    }
  };

  const runTicketLookup = async (ticketToSearch: string) => {
    const clean = ticketToSearch.trim().toUpperCase();
    if (!clean) {
      setLookupError("Enter a ticket number to check its status.");
      return;
    }
    setLookupError(null);
    setLookingUp(true);
    setLookedUpTicket(null);

    try {
      const res = await fetch(`/api/reports/lookup?ticket=${encodeURIComponent(clean)}`);
      const data = (await res.json()) as { report?: PublicTicketView; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || "Ticket not found.");
      }
      setLookedUpTicket(data.report);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Could not look up that ticket.");
    } finally {
      setLookingUp(false);
    }
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runTicketLookup(lookupInput);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={activeTab === "submit" ? "Report Inaccurate or Missing Information" : "Check Report Ticket Status"}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Flag className="h-4 w-4 text-[#015193] dark:text-[#87B9CF]" />
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                {activeTab === "submit"
                  ? "Report Inaccurate or Missing Information"
                  : "Track Report Status"}
              </h2>
            </div>
            {feature && activeTab === "submit" && (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Feature: <strong className="text-[var(--text-primary)]">{feature.title}</strong>
                {feature.layerName ? ` · ${feature.layerName}` : ` · ${feature.badge}`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-lg p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs (only shown when a feature is selected) */}
        {feature && (
          <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab("submit")}
              className={`border-b-2 px-3 py-2 text-xs font-semibold transition ${
                activeTab === "submit"
                  ? "border-[#015193] text-[#015193] dark:border-[#87B9CF] dark:text-[#87B9CF]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Submit Report
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("lookup")}
              className={`border-b-2 px-3 py-2 text-xs font-semibold transition ${
                activeTab === "lookup"
                  ? "border-[#015193] text-[#015193] dark:border-[#87B9CF] dark:text-[#87B9CF]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Check Ticket Status
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activeTab === "submit" && feature ? (
            submittedResult ? (
              /* Submission Confirmation View */
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-emerald-600/30 bg-emerald-600/10 p-3.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                    <div className="font-semibold">Your data report has been logged for review.</div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      Administrators can now inspect and resolve this issue in the RE Compass Admin Reports Log.
                    </p>
                  </div>
                </div>

                {/* Copyable Ticket Number Card */}
                <div className="rounded-xl border border-[#015193]/35 bg-[var(--bg-secondary)] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Your Report Ticket Number
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold tracking-wide text-[#015193] dark:text-[#87B9CF]">
                        {submittedResult.report.ticketNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyTicket(submittedResult.report.ticketNumber)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75]"
                    >
                      {copiedTicket ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Ticket
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Please copy and save this ticket number if you would like to follow up on the status and disposition of your report.
                  </p>
                </div>

                {/* Email Acknowledgement Status */}
                {submittedResult.emailDelivery.requested ? (
                  <div
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed ${
                      submittedResult.emailDelivery.status === "sent"
                        ? "border-[#015193]/30 bg-[#015193]/8 text-[var(--text-primary)]"
                        : "border-amber-500/35 bg-amber-500/10 text-[var(--text-primary)]"
                    }`}
                  >
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
                    <div>
                      {submittedResult.emailDelivery.status === "sent" ? (
                        <>
                          <strong>Acknowledgement email sent to {reporterEmail.trim()}.</strong>{" "}
                          It includes your ticket number and confirms that you will be emailed again once your report is resolved.
                        </>
                      ) : submittedResult.emailDelivery.status === "skipped_no_smtp" ? (
                        <>
                          <strong>Email saved ({reporterEmail.trim()}):</strong> Your email address has been recorded so you can be notified once your report is resolved. Outbound SMTP email delivery is not yet configured on this server, so please also copy your ticket number above.
                        </>
                      ) : (
                        <>
                          <strong>Email delivery issue:</strong> Your report was saved and your email ({reporterEmail.trim()}) was recorded, but the acknowledgement email could not be delivered right now. Please copy your ticket number above to check status anytime.
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-[var(--text-primary)]">
                    <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                    <div>
                      <strong>No email provided:</strong> Because you submitted anonymously, keep your ticket number (
                      <span className="font-mono font-semibold">{submittedResult.report.ticketNumber}</span>
                      ) safe so you can check the resolution status anytime using <strong>Check Ticket Status</strong>.
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("lookup");
                      void runTicketLookup(submittedResult.report.ticketNumber);
                    }}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#015193]"
                  >
                    View Ticket Status
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75]"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              /* Report Submission Form */
              <form onSubmit={handleSubmitReport} className="space-y-4">
                {submitError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Issue Category */}
                <div>
                  <label
                    htmlFor="report-issue-type"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    What needs correction? <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="report-issue-type"
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value as ReportIssueType)}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  >
                    {REPORT_ISSUE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {REPORT_ISSUE_TYPE_OPTIONS.find((o) => o.value === issueType)?.description}
                  </p>
                </div>

                {/* Affected Fields */}
                <div>
                  <label
                    htmlFor="report-affected-fields"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Affected Field(s) <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                  </label>
                  <input
                    id="report-affected-fields"
                    type="text"
                    value={affectedFields}
                    onChange={(e) => setAffectedFields(e.target.value)}
                    placeholder="e.g., Installed Capacity (MW), Developer, Coordinates, Status"
                    maxLength={300}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                {/* Description */}
                <div>
                  <label
                    htmlFor="report-description"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Details &amp; Suggested Correction <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="report-description"
                    required
                    minLength={10}
                    maxLength={3000}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what is inaccurate or missing, and include the updated or verified information if known..."
                    className="mt-1.5 w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                {/* Supporting Source / Reference */}
                <div>
                  <label
                    htmlFor="report-evidence"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Reference / Evidence Source{" "}
                    <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                  </label>
                  <input
                    id="report-evidence"
                    type="text"
                    value={evidenceSource}
                    onChange={(e) => setEvidenceSource(e.target.value)}
                    placeholder="e.g., DOE LoEPP update, DENR proclamation, official URL, or field observation"
                    maxLength={500}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                {/* Reporter Contact (Optional) */}
                <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="report-name"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Your Name / Org{" "}
                      <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                    </label>
                    <input
                      id="report-name"
                      type="text"
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder="Optional"
                      maxLength={120}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="report-email"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Email Address{" "}
                      <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
                    </label>
                    <input
                      id="report-email"
                      type="email"
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder="name@example.org (optional)"
                      maxLength={200}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    />
                  </div>
                </div>

                {/* Clear Notice on Optional Email & Copying Ticket Number */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">Email is not required.</strong>{" "}
                  If you leave email blank, be sure to copy your ticket number after submitting so you can follow up on the status of your report. If you enter your email, we will send an acknowledgement with your ticket number and notify you once your report is resolved.
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-tertiary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Submitting…
                      </>
                    ) : (
                      <>
                        <Flag className="h-3.5 w-3.5" />
                        Submit Report
                      </>
                    )}
                  </button>
                </div>
              </form>
            )
          ) : (
            /* Ticket Status Lookup Tab */
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Enter your RE Compass report ticket number (for example,{" "}
                <span className="font-mono font-semibold text-[var(--text-primary)]">REC-2026-A1B2C3</span>
                ) to check its review status and administrator disposition.
              </p>

              <form onSubmit={handleLookupSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="Enter ticket number (e.g., REC-2026-XXXXXX)"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-2 pl-8 pr-3 font-mono text-xs uppercase text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookingUp}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75] disabled:opacity-60"
                >
                  {lookingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Check Status"}
                </button>
              </form>

              {lookupError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{lookupError}</span>
                </div>
              )}

              {lookedUpTicket && (
                <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div>
                      <div className="font-mono text-sm font-bold text-[#015193] dark:text-[#87B9CF]">
                        {lookedUpTicket.ticketNumber}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                        {lookedUpTicket.featureTitle}
                      </div>
                    </div>
                    <span
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(
                        lookedUpTicket.status
                      )}`}
                    >
                      {REPORT_STATUS_LABELS[lookedUpTicket.status as ReportStatus] || lookedUpTicket.status}
                    </span>
                  </div>

                  <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Dataset / Layer
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                        {lookedUpTicket.layerName || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Issue Category
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                        {REPORT_ISSUE_TYPE_LABELS[lookedUpTicket.issueType as ReportIssueType] ||
                          lookedUpTicket.issueType}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Disposition
                      </dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                        {REPORT_DISPOSITION_LABELS[lookedUpTicket.disposition] ||
                          lookedUpTicket.disposition ||
                          "Pending Review"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Submitted
                      </dt>
                      <dd className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
                        <Clock className="h-3 w-3" />
                        {new Date(lookedUpTicket.createdAt).toLocaleString()}
                      </dd>
                    </div>
                  </dl>

                  {lookedUpTicket.resolutionNotes && (
                    <div className="rounded-lg border border-[#015193]/25 bg-[var(--bg-primary)] p-3 text-xs">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#015193] dark:text-[#87B9CF]">
                        Administrator Resolution Notes
                      </div>
                      <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
                        {lookedUpTicket.resolutionNotes}
                      </p>
                      {lookedUpTicket.resolvedAt && (
                        <div className="mt-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
                          Updated {new Date(lookedUpTicket.resolvedAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
