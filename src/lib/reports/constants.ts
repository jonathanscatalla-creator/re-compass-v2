export type ReportIssueType =
  | "inaccurate_info"
  | "missing_info"
  | "wrong_location"
  | "outdated_status"
  | "other";

export type ReportStatus = "open" | "in_review" | "resolved" | "dismissed";

export type ReportDisposition =
  | ""
  | "data_corrected"
  | "data_added"
  | "verified_accurate"
  | "duplicate"
  | "insufficient_evidence"
  | "deferred_source_agency";

export type ReportEmailStatus =
  | "not_requested"
  | "not_sent"
  | "sent"
  | "skipped_no_smtp"
  | "failed";

export const REPORT_ISSUE_TYPE_OPTIONS: { value: ReportIssueType; label: string; description: string }[] = [
  {
    value: "inaccurate_info",
    label: "Inaccurate Information",
    description: "Capacity, developer, technology, designation, or other attribute values are incorrect.",
  },
  {
    value: "missing_info",
    label: "Missing Information",
    description: "Important metadata fields, COD, permitting status, or boundaries are missing.",
  },
  {
    value: "wrong_location",
    label: "Wrong Location / Coordinates",
    description: "The map pin or boundary is plotted in the wrong barangay, municipality, or coordinates.",
  },
  {
    value: "outdated_status",
    label: "Outdated Project / Site Status",
    description: "Facility has been commissioned, decommissioned, upgraded, or re-classified.",
  },
  {
    value: "other",
    label: "Other Data Issue",
    description: "Duplicate record, naming discrepancy, or other data quality concern.",
  },
];

export const REPORT_ISSUE_TYPE_LABELS: Record<ReportIssueType, string> = {
  inaccurate_info: "Inaccurate Information",
  missing_info: "Missing Information",
  wrong_location: "Wrong Location / Coordinates",
  outdated_status: "Outdated Status",
  other: "Other Data Issue",
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: "Open",
  in_review: "In Review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const REPORT_DISPOSITION_OPTIONS: { value: Exclude<ReportDisposition, "">; label: string }[] = [
  { value: "data_corrected", label: "Data Corrected in Database" },
  { value: "data_added", label: "Missing Information Added" },
  { value: "verified_accurate", label: "Verified Accurate (No Change Needed)" },
  { value: "deferred_source_agency", label: "Deferred to Source Agency (DOE / DENR / NCIP)" },
  { value: "duplicate", label: "Duplicate of Existing Report" },
  { value: "insufficient_evidence", label: "Insufficient Evidence / Unverifiable" },
];

export const REPORT_DISPOSITION_LABELS: Record<string, string> = {
  "": "Pending Disposition",
  data_corrected: "Data Corrected in Database",
  data_added: "Missing Information Added",
  verified_accurate: "Verified Accurate (No Change Needed)",
  deferred_source_agency: "Deferred to Source Agency",
  duplicate: "Duplicate Report",
  insufficient_evidence: "Insufficient Evidence",
};

export const VALID_ISSUE_TYPES = new Set<string>(REPORT_ISSUE_TYPE_OPTIONS.map((o) => o.value));
export const VALID_REPORT_STATUSES = new Set<string>(["open", "in_review", "resolved", "dismissed"]);
export const VALID_REPORT_DISPOSITIONS = new Set<string>([
  "",
  ...REPORT_DISPOSITION_OPTIONS.map((o) => o.value),
]);
