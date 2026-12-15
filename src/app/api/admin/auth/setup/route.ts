import { NextRequest, NextResponse } from "next/server";
import { claimFirstRunAdmin } from "@/lib/auth/adminAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; passcode?: string };
    const session = await claimFirstRunAdmin(body.email || "", body.passcode || "");
    return NextResponse.json(session, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to initialize admin credentials.";
    if (msg === "ALREADY_CLAIMED") {
      return NextResponse.json(
        { error: "Admin access has already been claimed. Please sign in with your admin passcode." },
        { status: 409 }
      );
    }
    if (msg === "UNAUTHORIZED_ADMIN_EMAIL") {
      return NextResponse.json(
        { error: "This email address is not authorized for administrator access." },
        { status: 403 }
      );
    }
    const status =
      msg.includes("environment configuration")
        ? 409
        : msg.includes("valid") || msg.includes("at least") || msg.includes("too long")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
