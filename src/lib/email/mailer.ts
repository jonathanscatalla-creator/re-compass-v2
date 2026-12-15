import nodemailer from "nodemailer";
import {
  REPORT_DISPOSITION_LABELS,
  REPORT_ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  type ReportIssueType,
  type ReportStatus,
} from "@/lib/reports/constants";

export interface EmailSendResult {
  status: "sent" | "skipped_no_smtp" | "failed";
  error?: string;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, 240);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function getTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.toLowerCase() === "true"
      : port === 465;

  return nodemailer.createTransport({
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
}

function getFromAddress(): string {
  const from = process.env.SMTP_FROM?.trim();
  if (from) return sanitizeHeaderValue(from);
  const user = process.env.SMTP_USER?.trim() || "noreply@re-compass.local";
  return sanitizeHeaderValue(`RE Compass Philippines <${user}>`);
}

export async function sendReportAcknowledgementEmail(params: {
  to: string;
  ticketNumber: string;
  featureTitle: string;
  layerName: string;
  issueType: ReportIssueType;
  reporterName?: string;
}): Promise<EmailSendResult> {
  const transporter = getTransporter();
  if (!transporter) {
    return { status: "skipped_no_smtp" };
  }

  const issueLabel = REPORT_ISSUE_TYPE_LABELS[params.issueType] || params.issueType;
  const greeting = params.reporterName?.trim()
    ? `Dear ${params.reporterName.trim()},`
    : "Hello,";

  const subject = sanitizeHeaderValue(
    `[RE Compass] Report Received — Ticket ${params.ticketNumber}`
  );

  const text = [
    greeting,
    "",
    "Thank you for submitting a data quality report on RE Compass (Philippines).",
    "",
    `Ticket Number: ${params.ticketNumber}`,
    `Feature Reported: ${params.featureTitle}`,
    params.layerName ? `Dataset / Layer: ${params.layerName}` : "",
    `Issue Category: ${issueLabel}`,
    "",
    "Our data administration team will review your report. You will receive another email once your report has been resolved with the final disposition.",
    "",
    "You can also check the status of your report at any time in RE Compass using your ticket number above.",
    "",
    "— RE Compass Philippines Data Stewardship Team",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family:'Nunito Sans',Arial,sans-serif;max-width:560px;margin:0 auto;color:#333333;line-height:1.55;">
      <div style="height:4px;background:linear-gradient(90deg,#99AD24 0%,#72D600 18%,#5EA031 36%,#015193 60%,#004FFF 82%,#192B41 100%);border-radius:10px 10px 0 0;"></div>
      <div style="background:#192B41;color:#FDF8F0;padding:16px 20px;">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#87B9CF;">RE Compass · REI Philippines</div>
        <h2 style="margin:4px 0 0;font-size:18px;font-family:Barlow,Arial,sans-serif;">Data Report Acknowledgement</h2>
      </div>
      <div style="border:1px solid #DDD3C2;border-top:none;border-radius:0 0 10px 10px;padding:20px;background:#FDF8F0;">
        <p style="margin-top:0;">${escapeHtml(greeting)}</p>
        <p>Thank you for reporting inaccurate or missing information on RE Compass. Your report has been logged for review by our data administrators.</p>
        <div style="background:#FFFFFF;border:1px solid #DDD3C2;border-radius:8px;padding:12px 14px;margin:16px 0;">
          <div style="font-size:11px;text-transform:uppercase;color:#564A31;font-weight:600;">Ticket Number</div>
          <div style="font-family:monospace;font-size:18px;font-weight:700;color:#015193;margin-top:2px;">${escapeHtml(params.ticketNumber)}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin:12px 0;">
          <tr><td style="padding:6px 0;color:#564A31;width:140px;">Feature</td><td style="padding:6px 0;font-weight:600;color:#192B41;">${escapeHtml(params.featureTitle)}</td></tr>
          ${params.layerName ? `<tr><td style="padding:6px 0;color:#564A31;">Dataset / Layer</td><td style="padding:6px 0;">${escapeHtml(params.layerName)}</td></tr>` : ""}
          <tr><td style="padding:6px 0;color:#564A31;">Issue Category</td><td style="padding:6px 0;">${escapeHtml(issueLabel)}</td></tr>
        </table>
        <p style="margin-bottom:0;"><strong>What happens next:</strong> You will receive an email notification once your report has been reviewed and resolved. You can also check your ticket status anytime in RE Compass using your ticket number above.</p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: getFromAddress(),
      to: sanitizeHeaderValue(params.to),
      subject,
      text,
      html,
    });
    return { status: "sent" };
  } catch (err) {
    return {
      status: "failed",
      error: err instanceof Error ? err.message : "Failed to send acknowledgement email.",
    };
  }
}

export async function sendReportResolutionEmail(params: {
  to: string;
  ticketNumber: string;
  featureTitle: string;
  status: ReportStatus;
  disposition: string;
  resolutionNotes: string;
  reporterName?: string;
}): Promise<EmailSendResult> {
  const transporter = getTransporter();
  if (!transporter) {
    return { status: "skipped_no_smtp" };
  }

  const statusLabel = REPORT_STATUS_LABELS[params.status] || params.status;
  const dispositionLabel =
    REPORT_DISPOSITION_LABELS[params.disposition] || params.disposition || "Completed";
  const greeting = params.reporterName?.trim()
    ? `Dear ${params.reporterName.trim()},`
    : "Hello,";

  const subject = sanitizeHeaderValue(
    `[RE Compass] Report ${statusLabel} — Ticket ${params.ticketNumber}`
  );

  const text = [
    greeting,
    "",
    `Your RE Compass data quality report (${params.ticketNumber}) has been updated by an administrator.`,
    "",
    `Feature Reported: ${params.featureTitle}`,
    `Status: ${statusLabel}`,
    `Disposition: ${dispositionLabel}`,
    params.resolutionNotes ? `Resolution Notes: ${params.resolutionNotes}` : "",
    "",
    "Thank you for helping improve the accuracy and completeness of RE Compass (Philippines).",
    "",
    "— RE Compass Philippines Data Stewardship Team",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family:'Nunito Sans',Arial,sans-serif;max-width:560px;margin:0 auto;color:#333333;line-height:1.55;">
      <div style="height:4px;background:linear-gradient(90deg,#99AD24 0%,#72D600 18%,#5EA031 36%,#015193 60%,#004FFF 82%,#192B41 100%);border-radius:10px 10px 0 0;"></div>
      <div style="background:#192B41;color:#FDF8F0;padding:16px 20px;">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#87B9CF;">RE Compass · REI Philippines</div>
        <h2 style="margin:4px 0 0;font-size:18px;font-family:Barlow,Arial,sans-serif;">Report Resolution Update</h2>
      </div>
      <div style="border:1px solid #DDD3C2;border-top:none;border-radius:0 0 10px 10px;padding:20px;background:#FDF8F0;">
        <p style="margin-top:0;">${escapeHtml(greeting)}</p>
        <p>Your data quality report has been reviewed and updated by our administration team.</p>
        <div style="background:#FFFFFF;border:1px solid #DDD3C2;border-radius:8px;padding:12px 14px;margin:16px 0;">
          <div style="font-size:11px;text-transform:uppercase;color:#564A31;font-weight:600;">Ticket Number</div>
          <div style="font-family:monospace;font-size:18px;font-weight:700;color:#015193;margin-top:2px;">${escapeHtml(params.ticketNumber)}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin:12px 0;">
          <tr><td style="padding:6px 0;color:#564A31;width:140px;">Feature</td><td style="padding:6px 0;font-weight:600;color:#192B41;">${escapeHtml(params.featureTitle)}</td></tr>
          <tr><td style="padding:6px 0;color:#564A31;">Final Status</td><td style="padding:6px 0;font-weight:600;color:#192B41;">${escapeHtml(statusLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#564A31;">Disposition</td><td style="padding:6px 0;">${escapeHtml(dispositionLabel)}</td></tr>
        </table>
        ${
          params.resolutionNotes
            ? `<div style="background:#FFFFFF;border:1px solid #DDD3C2;border-radius:8px;padding:10px 12px;margin:14px 0;font-size:13px;"><strong>Administrator Notes:</strong><br/>${escapeHtml(params.resolutionNotes)}</div>`
            : ""
        }
        <p style="margin-bottom:0;">Thank you for helping improve the accuracy of RE Compass (Philippines).</p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: getFromAddress(),
      to: sanitizeHeaderValue(params.to),
      subject,
      text,
      html,
    });
    return { status: "sent" };
  } catch (err) {
    return {
      status: "failed",
      error: err instanceof Error ? err.message : "Failed to send resolution email.",
    };
  }
}
