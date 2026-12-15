import { NextRequest, NextResponse } from "next/server";
import { extractBearerToken, revokeAdminToken } from "@/lib/auth/adminAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      await revokeAdminToken(token);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to sign out.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
