import { NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/auth/adminAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = await getAdminAuthStatus();
    return NextResponse.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to inspect admin authentication status.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
