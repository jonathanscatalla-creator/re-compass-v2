import { NextRequest, NextResponse } from "next/server";
import { resolveRequestTier } from "@/lib/auth/tierAuth";
import {
  getPlantById,
  getPlantHistory,
  sanitizePlantRowForTier,
  verifyAuditChain,
} from "@/services/plantAuditService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const plant = await getPlantById(id);
    if (!plant) {
      return NextResponse.json({ error: "Power plant not found." }, { status: 404 });
    }

    const tier = await resolveRequestTier(req);
    const safePlant = sanitizePlantRowForTier(plant, tier);
    const masked = safePlant !== plant;

    const [verification, rawHistory] = await Promise.all([
      verifyAuditChain(id),
      getPlantHistory(id),
    ]);

    const history = masked
      ? rawHistory.map((rev) => ({
          ...rev,
          snapshot: {
            ...rev.snapshot,
            latitude: safePlant.latitude,
            longitude: safePlant.longitude,
            coordinateSource: safePlant.coordinateSource,
          },
          diffs: rev.diffs.filter(
            (d) => d.field !== "latitude" && d.field !== "longitude"
          ),
        }))
      : rawHistory;

    return NextResponse.json(
      { plant: safePlant, verification, history, accessTier: tier },
      { headers: { "X-Compass-Access-Tier": tier } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to verify audit chain.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
