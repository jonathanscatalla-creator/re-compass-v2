import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { INITIAL_SOURCES } from "@/data/sources/manifest";
import { generateSimulatedAuraResponse } from "@/lib/gemini/auraDemoEngine";
import { GET as getAuraStatusRoute } from "@/app/api/aura/status/route";
import { POST as postAuraChatRoute } from "@/app/api/aura/chat/route";
import type { ScreeningResult, StakeholderLens, SupportedLanguage } from "@/lib/types";

const DEFAULT_CHECKED_IDS = [
  "ra-9513",
  "ra-11038",
  "ra-8550",
  "ra-11995",
  "denr-dao-2023-08",
  "dpwh-ipp-framework",
];

function getDefaultCheckedSources() {
  return INITIAL_SOURCES.filter((s) => DEFAULT_CHECKED_IDS.includes(s.id));
}

describe("Aura Demo Simulation Engine & API Fallback", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("compares RA 9513 and RA 11038 (ENIPAS) grounded strictly in checked sources", () => {
    const activeSources = getDefaultCheckedSources();
    const res = generateSimulatedAuraResponse({
      message: "Compare how RA 9513 and RA 11038 (ENIPAS) interact on renewable energy siting and safeguards.",
      sources: activeSources,
      lens: "regulator",
      language: "en",
    });

    expect(res.visualSummary.verdictTone).toBe("conditional");
    expect(res.visualSummary.verdictLabel).toContain("Conditional");
    expect(res.multiFrameworkSynthesis).toBe(true);
    expect(res.answerMarkdown).toContain("RA 9513");
    expect(res.answerMarkdown).toContain("RA 11038");
    expect(res.citations.length).toBeGreaterThanOrEqual(2);

    const activeIds = new Set(activeSources.map((s) => s.id));
    for (const c of res.citations) {
      expect(activeIds.has(c.sourceId)).toBe(true);
      expect(c.index).toBeGreaterThanOrEqual(1);
      expect(c.index).toBeLessThanOrEqual(activeSources.length);
      expect(c.excerpt.length).toBeGreaterThan(10);
    }
    expect(res.followUpQuestions?.length).toBeGreaterThanOrEqual(1);
  });

  it("handles coastal/floating solar, PENCAS, FPIC, Horizon screening, and general fallback across lenses and languages", () => {
    const activeSources = getDefaultCheckedSources();

    const sampleScreening: ScreeningResult = {
      id: "scr-demo-1",
      createdAt: new Date().toISOString(),
      geometryType: "Polygon",
      geometry: {
        type: "Polygon",
        coordinates: [[[121.1, 14.3], [121.14, 14.3], [121.14, 14.26], [121.1, 14.26], [121.1, 14.3]]],
      },
      areaHa: 1850,
      centroid: [121.12, 14.28],
      verdict: "CONDITIONAL / HIGH-RISK",
      summaryHeadline: "Indicative Conditional Overlay",
      corridorName: "Laguna de Bay",
      findings: [
        {
          layerId: "ten_municipal_waters",
          layerName: "15-km Municipal Fishing Waters (Sim)",
          category: "tenurial",
          sensitivity: "conditional",
          featureName: "Laguna Lake Municipal Fishery Zone",
          overlapHa: 1200,
          overlapPct: 65,
          safeguardGuidance: "Consult FARMC and LGU under RA 8550.",
          maskedByCommunityShield: false,
          provenance: "simulated",
          isSimulated: true,
        },
      ],
    };

    const screeningReply = generateSimulatedAuraResponse({
      message: "What does my screened Laguna de Bay polygon mean for permitting?",
      sources: activeSources,
      lens: "lgu",
      language: "tl",
      screening: sampleScreening,
    });
    expect(screeningReply.visualSummary.verdictTone).toBe("conditional");
    expect(screeningReply.answerMarkdown).toContain("Laguna de Bay");
    expect(screeningReply.answerMarkdown).toContain("CONDITIONAL / HIGH-RISK");
    expect(screeningReply.answerMarkdown).toContain("DENR ECC");

    const lenses: StakeholderLens[] = [
      "general",
      "community_ip",
      "lgu",
      "regulator",
      "ecologist",
      "developer",
    ];
    const languages: SupportedLanguage[] = ["en", "tl", "ceb", "ilo", "hil"];

    for (const lens of lenses) {
      for (const language of languages) {
        const out = generateSimulatedAuraResponse({
          message: "What are the key safeguards for floating solar, PENCAS, and Living Consent FPIC?",
          sources: activeSources,
          lens,
          language,
        });
        expect(out.visualSummary.verdictLabel.length).toBeGreaterThan(3);
        expect(out.visualSummary.practicalNextStep.length).toBeGreaterThan(10);
        expect(out.answerMarkdown).toContain("Demo Simulation");
        expect(out.citations.length).toBeGreaterThan(0);
      }
    }

    // General keyword fallback on subset of sources
    const subset = INITIAL_SOURCES.slice(0, 2);
    const generalOut = generateSimulatedAuraResponse({
      message: "Summarize offshore wind incentives and grid rules",
      sources: subset,
      lens: "developer",
      language: "en",
    });
    expect(generalOut.citations.every((c) => subset.some((s) => s.id === c.sourceId))).toBe(true);
  });

  it("reports API key status accurately and falls back automatically to Demo Simulation when GEMINI_API_KEY is unset", async () => {
    delete process.env.GEMINI_API_KEY;

    const statusNoKey = await getAuraStatusRoute();
    expect(statusNoKey.status).toBe(200);
    const statusNoKeyJson = (await statusNoKey.json()) as {
      hasApiKey: boolean;
      defaultMode: string;
    };
    expect(statusNoKeyJson.hasApiKey).toBe(false);
    expect(statusNoKeyJson.defaultMode).toBe("demo");

    const activeSources = getDefaultCheckedSources();
    const autoChatRes = await postAuraChatRoute(
      new NextRequest("http://localhost:3000/api/aura/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Compare RA 9513 and RA 11038 (ENIPAS) on RE siting.",
          sources: activeSources,
          lens: "general",
          language: "en",
          mode: "auto",
        }),
      })
    );
    expect(autoChatRes.status).toBe(200);
    const autoChatJson = (await autoChatRes.json()) as {
      mode: string;
      hasApiKey: boolean;
      groundedSourceCount: number;
      structured: {
        visualSummary: { verdictLabel: string };
        citations: { sourceId: string }[];
        followUpQuestions?: string[];
      };
    };
    expect(autoChatJson.mode).toBe("demo");
    expect(autoChatJson.hasApiKey).toBe(false);
    expect(autoChatJson.groundedSourceCount).toBe(activeSources.length);
    expect(autoChatJson.structured.citations.length).toBeGreaterThan(0);
    expect(autoChatJson.structured.followUpQuestions?.length).toBeGreaterThan(0);

    // Explicit live mode without key returns 503 with helpful guidance
    const forcedLiveRes = await postAuraChatRoute(
      new NextRequest("http://localhost:3000/api/aura/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Test live mode without key",
          sources: activeSources,
          lens: "general",
          language: "en",
          mode: "live",
        }),
      })
    );
    expect(forcedLiveRes.status).toBe(503);

    // With GEMINI_API_KEY configured, /api/aura/status detects live capability and mode: "demo" still simulates cleanly
    process.env.GEMINI_API_KEY = "test-simulated-key-value";
    const statusWithKey = await getAuraStatusRoute();
    const statusWithKeyJson = (await statusWithKey.json()) as {
      hasApiKey: boolean;
      defaultMode: string;
    };
    expect(statusWithKeyJson.hasApiKey).toBe(true);
    expect(statusWithKeyJson.defaultMode).toBe("live");

    const forcedDemoRes = await postAuraChatRoute(
      new NextRequest("http://localhost:3000/api/aura/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Explain RA 11995 PENCAS natural capital accounting.",
          sources: activeSources,
          lens: "ecologist",
          language: "ceb",
          mode: "demo",
        }),
      })
    );
    expect(forcedDemoRes.status).toBe(200);
    const forcedDemoJson = (await forcedDemoRes.json()) as { mode: string; hasApiKey: boolean };
    expect(forcedDemoJson.mode).toBe("demo");
    expect(forcedDemoJson.hasApiKey).toBe(true);
  });
});
