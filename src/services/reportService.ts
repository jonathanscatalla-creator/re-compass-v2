import crypto from "crypto";
import { desc, eq } from "drizzle-orm";
import { ensureDatabaseSchema, getDb, type CompassDb } from "@/db";
import { featureReports, type FeatureReportRow } from "@/db/schema";
import {
  sendReportAcknowledgementEmail,
  sendReportResolutionEmail,
  type EmailSendResult,
} from "@/lib/email/mailer";
import {
  VALID_ISSUE_TYPES,
  VALID_REPORT_DISPOSITIONS,
  VALID_REPORT_STATUSES,
  type ReportDisposition,
  type ReportIssueType,
  type ReportStatus,
} from "@/lib/reports/constants";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface CreateReportInput {
  layerId?: string;
  layerName?: string;
  featureKey?: string;
  featureTitle: string;
  featureKind?: string;
  coordinates?: [number, number] | number[];
  issueType: ReportIssueType;
  affectedFields?: string;
  description: string;
  evidenceSource?: string;
  reporterName?: string;
  reporterEmail?: string;
  reporterTier?: string;
}

export interface PublicTicketView {
  ticketNumber: string;
  featureTitle: string;
  layerName: string;
  issueType: string;
  affectedFields: string;
  status: string;
  disposition: string;
  resolutionNotes: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  hasEmailOnFile: boolean;
}

export interface CreateReportResult {
  report: PublicTicketView;
  emailDelivery: {
    requested: boolean;
    status: "not_requested" | "sent" | "skipped_no_smtp" | "failed";
    error?: string;
  };
}

export interface UpdateReportDispositionInput {
  status: ReportStatus;
  disposition?: ReportDisposition;
  resolutionNotes?: string;
  sendNotificationEmail?: boolean;
}

export function generateTicketNumber(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `REC-${year}-${suffix}`;
}

function toPublicTicketView(row: FeatureReportRow): PublicTicketView {
  return {
    ticketNumber: row.ticketNumber,
    featureTitle: row.featureTitle,
    layerName: row.layerName,
    issueType: row.issueType,
    affectedFields: row.affectedFields,
    status: row.status,
    disposition: row.disposition,
    resolutionNotes: row.resolutionNotes,
    resolvedAt: row.resolvedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    hasEmailOnFile: Boolean(row.reporterEmail?.trim()),
  };
}

export async function createFeatureReport(
  input: CreateReportInput,
  db?: CompassDb
): Promise<CreateReportResult> {
  if (!db) {
    await ensureDatabaseSchema();
  }
  const activeDb = db ?? getDb();

  const featureTitle = String(input.featureTitle || "").trim().slice(0, 240);
  if (!featureTitle) {
    throw new Error("Feature title is required.");
  }

  const issueType = String(input.issueType || "").trim() as ReportIssueType;
  if (!VALID_ISSUE_TYPES.has(issueType)) {
    throw new Error("Please select a valid issue category.");
  }

  const description = String(input.description || "").trim().slice(0, 3000);
  if (description.length < 10) {
    throw new Error("Please provide at least 10 characters describing the inaccurate or missing information.");
  }

  const reporterEmail = String(input.reporterEmail || "").trim().toLowerCase().slice(0, 200);
  if (reporterEmail && !EMAIL_REGEX.test(reporterEmail)) {
    throw new Error("Please enter a valid email address or leave the email field blank.");
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const ticketNumber = generateTicketNumber();

  const layerId = String(input.layerId || "").trim().slice(0, 120);
  const layerName = String(input.layerName || "").trim().slice(0, 200);
  const featureKey = String(input.featureKey || "").trim().slice(0, 180);
  const featureKind = String(input.featureKind || "").trim().slice(0, 60);
  const affectedFields = String(input.affectedFields || "").trim().slice(0, 300);
  const evidenceSource = String(input.evidenceSource || "").trim().slice(0, 500);
  const reporterName = String(input.reporterName || "").trim().slice(0, 120);
  const reporterTier = String(input.reporterTier || "tier1_public").trim().slice(0, 40);

  const coords =
    Array.isArray(input.coordinates) &&
    input.coordinates.length >= 2 &&
    Number.isFinite(Number(input.coordinates[0])) &&
    Number.isFinite(Number(input.coordinates[1]))
      ? [Number(input.coordinates[0]), Number(input.coordinates[1])]
      : [];

  let emailStatus: "not_requested" | "sent" | "skipped_no_smtp" | "failed" = "not_requested";
  let emailError: string | undefined;

  if (reporterEmail) {
    const sendRes: EmailSendResult = await sendReportAcknowledgementEmail({
      to: reporterEmail,
      ticketNumber,
      featureTitle,
      layerName,
      issueType,
      reporterName,
    });
    emailStatus = sendRes.status;
    emailError = sendRes.error;
  }

  const row = {
    id,
    ticketNumber,
    layerId,
    layerName,
    featureKey,
    featureTitle,
    featureKind,
    coordinatesJson: JSON.stringify(coords),
    issueType,
    affectedFields,
    description,
    evidenceSource,
    reporterName,
    reporterEmail,
    reporterTier,
    status: "open",
    disposition: "",
    resolutionNotes: "",
    resolvedBy: "",
    resolvedAt: null,
    ackEmailStatus: emailStatus,
    resolutionEmailStatus: "not_sent",
    createdAt: now,
    updatedAt: now,
  };

  await activeDb.insert(featureReports).values(row);

  return {
    report: toPublicTicketView(row),
    emailDelivery: {
      requested: Boolean(reporterEmail),
      status: emailStatus,
      ...(emailError ? { error: emailError } : {}),
    },
  };
}

export async function getReportByTicketNumber(
  ticketNumber: string,
  db?: CompassDb
): Promise<PublicTicketView | null> {
  if (!db) {
    await ensureDatabaseSchema();
  }
  const activeDb = db ?? getDb();
  const normalized = String(ticketNumber || "").trim().toUpperCase();
  if (!normalized) return null;

  const rows = await activeDb
    .select()
    .from(featureReports)
    .where(eq(featureReports.ticketNumber, normalized))
    .limit(1);

  if (!rows[0]) return null;
  return toPublicTicketView(rows[0]);
}

export async function listFeatureReports(
  opts?: {
    status?: string;
    search?: string;
  },
  db?: CompassDb
): Promise<{
  items: FeatureReportRow[];
  counts: { all: number; open: number; in_review: number; resolved: number; dismissed: number };
}> {
  if (!db) {
    await ensureDatabaseSchema();
  }
  const activeDb = db ?? getDb();

  const allRows = await activeDb
    .select()
    .from(featureReports)
    .orderBy(desc(featureReports.createdAt));

  const counts = {
    all: allRows.length,
    open: 0,
    in_review: 0,
    resolved: 0,
    dismissed: 0,
  };
  for (const r of allRows) {
    if (r.status === "open") counts.open++;
    else if (r.status === "in_review") counts.in_review++;
    else if (r.status === "resolved") counts.resolved++;
    else if (r.status === "dismissed") counts.dismissed++;
  }

  const statusFilter = (opts?.status || "all").trim();
  const q = (opts?.search || "").trim().toLowerCase();

  const filtered = allRows.filter((r) => {
    if (statusFilter && statusFilter !== "all" && r.status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      r.ticketNumber.toLowerCase().includes(q) ||
      r.featureTitle.toLowerCase().includes(q) ||
      r.layerName.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.reporterEmail.toLowerCase().includes(q) ||
      r.reporterName.toLowerCase().includes(q) ||
      r.disposition.toLowerCase().includes(q)
    );
  });

  return { items: filtered, counts };
}

export async function updateFeatureReportDisposition(
  reportId: string,
  patch: UpdateReportDispositionInput,
  adminEmail: string,
  db?: CompassDb
): Promise<{
  report: FeatureReportRow;
  emailDelivery: {
    attempted: boolean;
    status: "not_sent" | "sent" | "skipped_no_smtp" | "failed";
    error?: string;
  };
}> {
  if (!db) {
    await ensureDatabaseSchema();
  }
  const activeDb = db ?? getDb();

  const existing = await activeDb
    .select()
    .from(featureReports)
    .where(eq(featureReports.id, reportId))
    .limit(1);

  const current = existing[0];
  if (!current) {
    throw new Error("Report not found.");
  }

  const nextStatus = String(patch.status || "").trim() as ReportStatus;
  if (!VALID_REPORT_STATUSES.has(nextStatus)) {
    throw new Error("Invalid report status.");
  }

  const nextDisposition = String(patch.disposition ?? current.disposition ?? "").trim();
  if (!VALID_REPORT_DISPOSITIONS.has(nextDisposition)) {
    throw new Error("Invalid disposition value.");
  }

  const isClosing = nextStatus === "resolved" || nextStatus === "dismissed";
  if (isClosing && !nextDisposition) {
    throw new Error("Please select a disposition when resolving or dismissing a report.");
  }

  const nextNotes = String(patch.resolutionNotes ?? current.resolutionNotes ?? "")
    .trim()
    .slice(0, 3000);
  const now = new Date().toISOString();
  const nextResolvedAt = isClosing ? current.resolvedAt || now : null;
  const nextResolvedBy = isClosing ? adminEmail : current.resolvedBy;

  let resolutionEmailStatus = current.resolutionEmailStatus as
    | "not_sent"
    | "sent"
    | "skipped_no_smtp"
    | "failed";
  let emailAttempted = false;
  let emailError: string | undefined;

  const shouldEmail =
    Boolean(current.reporterEmail?.trim()) &&
    isClosing &&
    (patch.sendNotificationEmail ?? true);

  if (shouldEmail) {
    emailAttempted = true;
    const res = await sendReportResolutionEmail({
      to: current.reporterEmail,
      ticketNumber: current.ticketNumber,
      featureTitle: current.featureTitle,
      status: nextStatus,
      disposition: nextDisposition,
      resolutionNotes: nextNotes,
      reporterName: current.reporterName,
    });
    resolutionEmailStatus = res.status;
    emailError = res.error;
  }

  await activeDb
    .update(featureReports)
    .set({
      status: nextStatus,
      disposition: nextDisposition,
      resolutionNotes: nextNotes,
      resolvedBy: nextResolvedBy,
      resolvedAt: nextResolvedAt,
      resolutionEmailStatus,
      updatedAt: now,
    })
    .where(eq(featureReports.id, reportId));

  const updated: FeatureReportRow = {
    ...current,
    status: nextStatus,
    disposition: nextDisposition,
    resolutionNotes: nextNotes,
    resolvedBy: nextResolvedBy,
    resolvedAt: nextResolvedAt,
    resolutionEmailStatus,
    updatedAt: now,
  };

  return {
    report: updated,
    emailDelivery: {
      attempted: emailAttempted,
      status: resolutionEmailStatus,
      ...(emailError ? { error: emailError } : {}),
    },
  };
}
