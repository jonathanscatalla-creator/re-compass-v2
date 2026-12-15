import { NextRequest, NextResponse } from "next/server";
import { buildStudioPrompt } from "@/lib/gemini/auraPrompt";
import {
  callWithModelFallback,
  createGeminiClient,
  formatGeminiError,
  getGeminiApiKey,
  getGeminiModel,
} from "@/lib/gemini/client";
import type {
  RegulatorySource,
  StakeholderLens,
  StudioArtifact,
  StudioCustomizationOptions,
  StudioOutputType,
  SupportedLanguage,
} from "@/lib/types";

interface StudioRequestBody {
  type: StudioOutputType;
  sources: RegulatorySource[];
  lens: StakeholderLens;
  language: SupportedLanguage;
  customTopic?: string;
  customization?: StudioCustomizationOptions;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}

function sanitizeSvg(svgRaw?: string): string | undefined {
  if (!svgRaw || typeof svgRaw !== "string") return undefined;
  const cleaned = svgRaw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "")
    .replace(/javascript:/gi, "");
  return cleaned.includes("<svg") ? cleaned : undefined;
}

function formatCustomizationSummary(
  type: StudioOutputType,
  opts?: StudioCustomizationOptions
): string | undefined {
  if (!opts) return undefined;
  const parts: string[] = [];
  if (type === "summary" && opts.reportFormat) {
    parts.push(opts.reportFormat.replace(/_/g, " "));
  } else if (type === "infographic" && opts.infographicFocus) {
    parts.push(opts.infographicFocus.replace(/_/g, " "));
  } else if (type === "table" && opts.tablePreset) {
    parts.push(opts.tablePreset.replace(/_/g, " "));
  } else if (type === "graphic" && opts.diagramType) {
    parts.push(opts.diagramType.replace(/_/g, " "));
  }
  if (opts.detailLevel) {
    parts.push(opts.detailLevel);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as StudioRequestBody;
    const {
      type,
      sources = [],
      lens = "general",
      language = "en",
      customTopic,
      customization,
    } = body;

    if (!["summary", "infographic", "table", "graphic"].includes(type)) {
      return NextResponse.json({ error: "Unsupported Studio output type." }, { status: 400 });
    }
    if (sources.length === 0) {
      return NextResponse.json(
        { error: "Select at least 1 source in the Sources panel first." },
        { status: 400 }
      );
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured. Please check or select your Gemini API key in the Settings > Secrets panel.",
        },
        { status: 503 }
      );
    }

    const activeSources = sources;
    const model = getGeminiModel();
    const ai = createGeminiClient(apiKey);
    const prompt = buildStudioPrompt(
      type,
      lens,
      language,
      activeSources,
      customTopic,
      customization
    );

    const response = await callWithModelFallback(model, (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
        },
      })
    );

    const rawText = (response.text || "").trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "Studio received an empty response from Gemini. Please try again." },
        { status: 502 }
      );
    }
    const parsed = JSON.parse(stripJsonFences(rawText)) as Partial<StudioArtifact>;

    const artifact: StudioArtifact = {
      id: `studio-${type}-${Date.now()}`,
      type,
      title: parsed.title || `RE Compass ${type.toUpperCase()}`,
      createdAt: new Date().toISOString(),
      sourceCount: activeSources.length,
      customizationSummary: formatCustomizationSummary(type, customization),
      customization,
      summarySections: Array.isArray(parsed.summarySections) ? parsed.summarySections : undefined,
      keyTakeaway: parsed.keyTakeaway,
      infographicStats: Array.isArray(parsed.infographicStats) ? parsed.infographicStats : undefined,
      infographicPillars: Array.isArray(parsed.infographicPillars)
        ? parsed.infographicPillars
        : undefined,
      tableHeaders: Array.isArray(parsed.tableHeaders) ? parsed.tableHeaders : undefined,
      tableRows: Array.isArray(parsed.tableRows) ? parsed.tableRows : undefined,
      svgCode: sanitizeSvg(parsed.svgCode),
      graphicCaption: parsed.graphicCaption,
    };

    return NextResponse.json({ artifact });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
