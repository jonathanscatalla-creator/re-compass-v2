import { NextRequest, NextResponse } from "next/server";
import {
  getPlantById,
  getPlantHistory,
  verifyAuditChain,
} from "@/services/plantAuditService";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const plant = await getPlantById(id);
    if (!plant) {
      return NextResponse.json({ error: "Power plant not found." }, { status: 404 });
    }

    const [verification, history] = await Promise.all([
      verifyAuditChain(id),
      getPlantHistory(id),
    ]);

    return NextResponse.json({ plant, verification, history });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to verify audit chain.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
