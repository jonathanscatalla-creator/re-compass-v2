"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Flag,
  Search,
  RefreshCw,
  CheckCircle2,
  Mail,
  X,
  Loader2,
  AlertCircle,
  MapPin,
  Clock,
} from "lucide-react";
import type { FeatureReportRow } from "@/db/schema";
import {
  REPORT_DISPOSITION_LABELS,
  REPORT_DISPOSITION_OPTIONS,
  REPORT_ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  type ReportDisposition,
  type ReportIssueType,
  type ReportStatus,
} from "@/lib/reports/constants";

interface ReportCounts {
  all: number;
  open: number;
  in_review: number;
  resolved: number;
  dismissed: number;
}

interface AdminReportsPanelProps {
  adminToken: string;
  onToast: (msg: string) => void;
  onCountsChanged?: (counts: ReportCounts) => void;
}

function getStatusClasses(status: string): string {
  switch (status) {
    case "resolved":
      return "border-emerald-600/30 bg-emerald-600/12 text-emerald-800 dark:text-emerald-300";
    case "in_review":
      return "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300";
    case "dismissed":
      return "border-slate-500/30 bg-slate-500/12 text-slate-700 dark:text-slate-300";
    default:
      return "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300";
  }
}

function formatEmailBadge(status: string): string {
  switch (status) {
    case "sent":
      return "Sent";
    case "skipped_no_smtp":
      return "Recorded (SMTP unset)";
    case "failed":
      return "Delivery failed";
    case "not_requested":
      return "No email";
    default:
      return "Not sent";
  }
}

export function AdminReportsPanel({
  adminToken,
  onToast,
  onCountsChanged,
}: AdminReportsPanelProps) {
  const [reports, setReports] = useState<FeatureReportRow[]>([]);
  const [counts, setCounts] = useState<ReportCounts>({
    all: 0,
    open: 0,
    in_review: 0,
    resolved: 0,
    dismissed: 0,
  });
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | ReportStatus>("all");
  const [search, setSearch] = useState("");

  // Selected report for disposition/resolution modal
  const [activeReport, setActiveReport] = useState<FeatureReportRow | null>(null);
  const [formStatus, setFormStatus] = useState<ReportStatus>("in_review");
  const [formDisposition, setFormDisposition] = useState<ReportDisposition>("");
  const [formNotes, setFormNotes] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const onCountsChangedRef = useRef(onCountsChanged);
  useEffect(() => {
    onCountsChangedRef.current = onCountsChanged;
  }, [onCountsChanged]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        search,
      });
      const res = await fetch(`/api/admin/reports?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        items?: FeatureReportRow[];
        counts?: ReportCounts;
        smtpConfigured?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Failed to load issue reports.");
      setReports(data.items || []);
      if (data.counts) {
        setCounts(data.counts);
        onCountsChangedRef.current?.(data.counts);
      }
      setSmtpConfigured(Boolean(data.smtpConfigured));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load issue reports.");
    } finally {
      setLoading(false);
    }
  }, [adminToken, statusFilter, search]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const openReportDrawer = (report: FeatureReportRow) => {
    setActiveReport(report);
    setFormStatus((report.status as ReportStatus) || "open");
    setFormDisposition((report.disposition as ReportDisposition) || "");
    setFormNotes(report.resolutionNotes || "");
    setSendEmail(Boolean(report.reporterEmail));
    setSaveError(null);
  };

  const handleSaveDisposition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReport) return;
    setSaveError(null);
    setSaving(true);

    try {
      const res = await fetch(`/api/admin/reports/${encodeURIComponent(activeReport.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          status: formStatus,
          disposition: formDisposition,
          resolutionNotes: formNotes,
          sendNotificationEmail: sendEmail,
        }),
      });
      const data = (await res.json()) as {
        report?: FeatureReportRow;
        emailDelivery?: {
          attempted: boolean;
          status: string;
          error?: string;
        };
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || "Failed to update report.");
      }

      let toastMsg = `Ticket ${data.report.ticketNumber} updated to ${
        REPORT_STATUS_LABELS[data.report.status as ReportStatus] || data.report.status
      }.`;
      if (data.emailDelivery?.attempted) {
        if (data.emailDelivery.status === "sent") {
          toastMsg += ` Resolution email sent to ${data.report.reporterEmail}.`;
        } else if (data.emailDelivery.status === "skipped_no_smtp") {
          toastMsg += " Email notification skipped (SMTP not configured).";
        } else if (data.emailDelivery.status === "failed") {
          toastMsg += " Resolution saved, but email delivery failed.";
        }
      }

      setActiveReport(null);
      onToast(toastMsg);
      await loadReports();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save disposition.");
    } finally {
      setSaving(false);
    }
  };

  const parseCoords = (raw: string): string => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length >= 2) {
        return `${Number(parsed[1]).toFixed(4)}°N, ${Number(parsed[0]).toFixed(4)}°E`;
      }
    } catch {
      // ignore invalid JSON
    }
    return "—";
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40 px-6 py-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Open Reports</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {counts.open}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">In Review</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {counts.in_review}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Resolved</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {counts.resolved}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Dismissed</div>
          <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-[var(--text-secondary)]">
            {counts.dismissed}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-6 py-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ticket #, feature name, layer, or email…"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-0.5">
            {(
              [
                { key: "all", label: `All (${counts.all})` },
                { key: "open", label: `Open (${counts.open})` },
                { key: "in_review", label: `In Review (${counts.in_review})` },
                { key: "resolved", label: `Resolved (${counts.resolved})` },
                { key: "dismissed", label: `Dismissed (${counts.dismissed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  statusFilter === tab.key
                    ? "bg-[#015193] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadReports()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[#015193]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 border-b border-red-500/30 bg-red-500/10 px-6 py-2.5 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Reports Table */}
      <div className="flex-1 overflow-auto p-6">
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          {loading && !reports.length ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#015193]" />
              Loading issue reports…
            </div>
          ) : !reports.length ? (
            <div className="px-6 py-16 text-center">
              <Flag className="mx-auto h-7 w-7 text-[var(--text-secondary)] opacity-60" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No feature issue reports found
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                When users report inaccurate or missing metadata from any map feature info card in Horizon, their tickets appear here for review and disposition.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[11px] font-semibold text-[var(--text-secondary)]">
                  <th className="px-4 py-2.5">Ticket #</th>
                  <th className="px-4 py-2.5">Feature &amp; Dataset</th>
                  <th className="px-4 py-2.5">Issue</th>
                  <th className="px-4 py-2.5">Reporter</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Disposition</th>
                  <th className="px-4 py-2.5">Submitted</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {reports.map((report) => (
                  <tr key={report.id} className="hover:bg-[var(--bg-secondary)]/60">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-bold text-[#015193] dark:text-[#87B9CF]">
                      {report.ticketNumber}
                    </td>
                    <td className="max-w-[230px] px-4 py-3">
                      <div className="truncate font-semibold text-[var(--text-primary)]">
                        {report.featureTitle}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {report.layerName || report.featureKind || "Map Feature"}
                      </div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">
                        {REPORT_ISSUE_TYPE_LABELS[report.issueType as ReportIssueType] ||
                          report.issueType}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {report.description}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {report.reporterEmail ? (
                        <div>
                          <div className="font-medium text-[var(--text-primary)]">
                            {report.reporterEmail}
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            Ack: {formatEmailBadge(report.ackEmailStatus)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {report.reporterName || "Anonymous"}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold ${getStatusClasses(
                          report.status
                        )}`}
                      >
                        {REPORT_STATUS_LABELS[report.status as ReportStatus] || report.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-[var(--text-secondary)]">
                      {REPORT_DISPOSITION_LABELS[report.disposition] ||
                        report.disposition ||
                        "Pending"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {new Date(report.createdAt).toLocaleDateString()}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openReportDrawer(report)}
                        className="rounded-lg border border-[#015193]/35 bg-[#015193]/8 px-3 py-1.5 text-[11px] font-semibold text-[#015193] transition hover:bg-[#015193] hover:text-white dark:border-[#87B9CF]/40 dark:text-[#7DD3DC]"
                      >
                        Review / Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Resolution & Disposition Modal */}
      {activeReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Resolve Report ${activeReport.ticketNumber}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#015193] dark:text-[#87B9CF]">
                    {activeReport.ticketNumber}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${getStatusClasses(
                      activeReport.status
                    )}`}
                  >
                    {REPORT_STATUS_LABELS[activeReport.status as ReportStatus] || activeReport.status}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-[var(--text-primary)]">
                  {activeReport.featureTitle}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {activeReport.layerName || activeReport.layerId || activeReport.featureKind}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveReport(null)}
                aria-label="Close report review modal"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Reported Details Summary */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-xs">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Issue Category
                    </span>
                    <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                      {REPORT_ISSUE_TYPE_LABELS[activeReport.issueType as ReportIssueType] ||
                        activeReport.issueType}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Coordinates
                    </span>
                    <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-primary)]">
                      <MapPin className="h-3 w-3 text-[#015193]" />
                      {parseCoords(activeReport.coordinatesJson)}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Reporter
                    </span>
                    <div className="mt-0.5 text-[var(--text-primary)]">
                      {activeReport.reporterName ? `${activeReport.reporterName} · ` : ""}
                      {activeReport.reporterEmail || "Anonymous (No email provided)"}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Submitted
                    </span>
                    <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      <Clock className="h-3 w-3" />
                      {new Date(activeReport.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                {activeReport.affectedFields && (
                  <div className="border-t border-[var(--border-subtle)] pt-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Affected Field(s)
                    </span>
                    <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                      {activeReport.affectedFields}
                    </div>
                  </div>
                )}

                <div className="border-t border-[var(--border-subtle)] pt-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    User Description / Suggested Correction
                  </span>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--text-primary)]">
                    {activeReport.description}
                  </p>
                </div>

                {activeReport.evidenceSource && (
                  <div className="border-t border-[var(--border-subtle)] pt-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Reference / Supporting Source
                    </span>
                    <div className="mt-0.5 break-all text-[var(--text-primary)]">
                      {activeReport.evidenceSource}
                    </div>
                  </div>
                )}

                {activeReport.reporterEmail && (
                  <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-secondary)]">
                    <span>
                      <strong>Ack Email:</strong> {formatEmailBadge(activeReport.ackEmailStatus)}
                    </span>
                    <span>
                      <strong>Resolution Email:</strong>{" "}
                      {formatEmailBadge(activeReport.resolutionEmailStatus)}
                    </span>
                  </div>
                )}
              </div>

              {/* Admin Disposition Form */}
              <form id="admin-disposition-form" onSubmit={handleSaveDisposition} className="space-y-3.5">
                {saveError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="admin-report-status"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Report Status
                    </label>
                    <select
                      id="admin-report-status"
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as ReportStatus)}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="open">Open</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-report-disposition"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Disposition{" "}
                      {(formStatus === "resolved" || formStatus === "dismissed") && (
                        <span className="text-red-600">*</span>
                      )}
                    </label>
                    <select
                      id="admin-report-disposition"
                      value={formDisposition}
                      onChange={(e) => setFormDisposition(e.target.value as ReportDisposition)}
                      required={formStatus === "resolved" || formStatus === "dismissed"}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                    >
                      <option value="">Select a disposition…</option>
                      {REPORT_DISPOSITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-report-notes"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Resolution Notes{" "}
                    <span className="font-normal text-[var(--text-secondary)]">
                      (visible on ticket lookup &amp; included in resolution email)
                    </span>
                  </label>
                  <textarea
                    id="admin-report-notes"
                    rows={3}
                    maxLength={3000}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Summarize what was verified, updated in the database, or why this disposition was chosen…"
                    className="mt-1.5 w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#015193]"
                  />
                </div>

                {activeReport.reporterEmail &&
                  (formStatus === "resolved" || formStatus === "dismissed") && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sendEmail}
                          onChange={(e) => setSendEmail(e.target.checked)}
                          className="mt-0.5 accent-[#015193]"
                        />
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                            <Mail className="h-3.5 w-3.5 text-[#015193]" />
                            Email resolution &amp; disposition to {activeReport.reporterEmail}
                          </div>
                          {!smtpConfigured && (
                            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                              SMTP credentials (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`) are not configured yet on the server; saving will still record the disposition for ticket lookup.
                            </p>
                          )}
                        </div>
                      </label>
                    </div>
                  )}
              </form>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 py-3">
              <button
                type="button"
                onClick={() => setActiveReport(null)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="admin-disposition-form"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#015193] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#013F75] disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Save Disposition
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
