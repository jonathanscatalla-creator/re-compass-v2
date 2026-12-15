import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { listFeatureReports } from "@/services/reportService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const status = req.nextUrl.searchParams.get("status") || "all";
    const search = req.nextUrl.searchParams.get("search") || "";
    const result = await listFeatureReports({ status, search });

    return NextResponse.json({
      ...result,
      smtpConfigured: isSmtpConfigured(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load issue reports.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
