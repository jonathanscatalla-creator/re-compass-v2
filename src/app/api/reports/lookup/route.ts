import { NextRequest, NextResponse } from "next/server";
import { getReportByTicketNumber } from "@/services/reportService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ticket = req.nextUrl.searchParams.get("ticket") || "";
    if (!ticket.trim()) {
      return NextResponse.json(
        { error: "Please enter a ticket number (for example, REC-2026-XXXXXX)." },
        { status: 400 }
      );
    }

    const report = await getReportByTicketNumber(ticket);
    if (!report) {
      return NextResponse.json(
        { error: `No report found for ticket "${ticket.trim().toUpperCase()}". Please double-check the ticket number.` },
        { status: 404 }
      );
    }

    return NextResponse.json({ report });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to look up report status.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
