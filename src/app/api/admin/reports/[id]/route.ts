import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import {
  updateFeatureReportDisposition,
  type UpdateReportDispositionInput,
} from "@/services/reportService";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const { id } = await context.params;
    const body = (await req.json()) as Partial<UpdateReportDispositionInput>;

    const result = await updateFeatureReportDisposition(
      id,
      {
        status: body.status as UpdateReportDispositionInput["status"],
        disposition: body.disposition,
        resolutionNotes: body.resolutionNotes,
        sendNotificationEmail: body.sendNotificationEmail,
      },
      admin.email
    );

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update report disposition.";
    const status = msg.includes("not found")
      ? 404
      : msg.includes("Invalid") || msg.includes("Please select")
      ? 400
      : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
