import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth/adminAuth";
import {
  getLayerMutationCounts,
  listRecentSpatialAuditLog,
  loadLayerManifest,
} from "@/services/layerFeatureService";
import { listPlantRows } from "@/services/plantAuditService";
import { listFeatureReports } from "@/services/reportService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdminAuth(req);
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
    }

    const [manifest, mutationCounts, allPlants, recentAudit, reportsSummary] = await Promise.all([
      Promise.resolve(loadLayerManifest()),
      getLayerMutationCounts(),
      listPlantRows({ includeDeleted: true }),
      listRecentSpatialAuditLog(40),
      listFeatureReports(),
    ]);

    const activePlants = allPlants.filter((p) => p.isDeleted === 0).length;
    const deletedPlants = allPlants.filter((p) => p.isDeleted === 1).length;
    const modifiedPlants = allPlants.filter((p) => p.isDeleted === 0 && p.currentVersion > 1).length;

    return NextResponse.json({
      manifest,
      mutationCounts,
      plantStats: {
        active: activePlants,
        modified: modifiedPlants,
        deleted: deletedPlants,
      },
      recentAudit,
      reportCounts: reportsSummary.counts,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load database overview.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
