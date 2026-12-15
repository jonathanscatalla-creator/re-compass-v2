import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseSchema, getDb } from "@/db";
import { spatialFeatureAuditLog } from "@/db/schema";
import {
  canExportClupForTier,
  canViewUnmaskedAncestralForTier,
  isValidRegularTier,
  issueTierSessionToken,
} from "@/lib/auth/tierAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      tier?: unknown;
      email?: unknown;
    };

    if (!isValidRegularTier(body.tier)) {
      return NextResponse.json(
        { error: "Invalid access tier requested." },
        { status: 400 }
      );
    }

    const email =
      typeof body.email === "string" && body.email.trim()
        ? body.email.trim().slice(0, 160)
        : `${body.tier}@rei-ph.org`;

    const issued = issueTierSessionToken(body.tier, email);

    if (body.tier === "tier3_regulator") {
      try {
        await ensureDatabaseSchema();
        const db = getDb();
        await db.insert(spatialFeatureAuditLog).values({
          id: crypto.randomUUID(),
          layerId: "__access_tier__",
          featureKey: "tier3_regulator",
          featureName: "Tier 3 Regulator Unmasked View",
          action: "tier_unlock",
          changedBy: email,
          changeReason: "Activated Tier 3 Regulator unmasked ancestral boundary session",
          beforeJson: null,
          afterJson: JSON.stringify({ tier: body.tier, expiresAt: issued.expiresAt }),
          timestamp: new Date().toISOString(),
        });
      } catch {
        // Non-blocking audit write failure should not prevent session issuance
      }
    }

    return NextResponse.json({
      token: issued.token,
      tier: issued.tier,
      expiresAt: issued.expiresAt,
      capabilities: {
        canViewUnmaskedAncestral: canViewUnmaskedAncestralForTier(issued.tier),
        canExportClupScreening: canExportClupForTier(issued.tier),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to initialize access tier session." },
      { status: 400 }
    );
  }
}
