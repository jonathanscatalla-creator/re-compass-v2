import { NextRequest, NextResponse } from "next/server";
import { authenticateAdmin } from "@/lib/auth/adminAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; passcode?: string };
    const session = await authenticateAdmin(body.email || "", body.passcode || "");
    return NextResponse.json(session);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Authentication failed.";
    const status = msg.includes("Invalid") || msg.includes("required") || msg.includes("claimed") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
