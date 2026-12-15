import { NextRequest, NextResponse } from "next/server";
import { resolveRequestTier } from "@/lib/auth/tierAuth";
import { createFeatureReport, type CreateReportInput } from "@/services/reportService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<CreateReportInput>;
    const serverTier = await resolveRequestTier(req);
    const result = await createFeatureReport({
      layerId: body.layerId,
      layerName: body.layerName,
      featureKey: body.featureKey,
      featureTitle: String(body.featureTitle || ""),
      featureKind: body.featureKind,
      coordinates: body.coordinates,
      issueType: body.issueType as CreateReportInput["issueType"],
      affectedFields: body.affectedFields,
      description: String(body.description || ""),
      evidenceSource: body.evidenceSource,
      reporterName: body.reporterName,
      reporterEmail: body.reporterEmail,
      reporterTier: serverTier,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to submit report.";
    const isValidation =
      msg.includes("required") ||
      msg.includes("valid") ||
      msg.includes("at least 10");
    return NextResponse.json({ error: msg }, { status: isValidation ? 400 : 500 });
  }
}
