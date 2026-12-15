import { NextResponse } from "next/server";
import { getGeminiApiKey, getGeminiModel } from "@/lib/gemini/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const hasApiKey = Boolean(getGeminiApiKey());
  return NextResponse.json({
    hasApiKey,
    defaultMode: hasApiKey ? "live" : "demo",
    model: getGeminiModel(),
  });
}
