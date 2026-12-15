import { NextRequest, NextResponse } from "next/server";
import { buildStudioPrompt } from "@/lib/gemini/auraPrompt";
import { extractJsonObject } from "@/lib/gemini/auraResponse";
import {
  callWithModelFallback,
  createGeminiClient,
  formatGeminiError,
  getGeminiApiKey,
  getGeminiModel,
} from "@/lib/gemini/client";
import { sanitizeSvg } from "@/lib/gemini/svgSanitizer";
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
  let body: StudioRequestBody;
  try {
    body = (await req.json()) as StudioRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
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
    if (!Array.isArray(sources) || sources.length === 0) {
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

    let parsed: Partial<StudioArtifact>;
    try {
      const candidate = extractJsonObject(rawText);
      const decoded = JSON.parse(candidate) as unknown;
      if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
        throw new Error("Non-object Studio payload");
      }
      parsed = decoded as Partial<StudioArtifact>;
    } catch {
      return NextResponse.json(
        {
          error:
            "Studio could not parse the generated JSON structure from Gemini. Please retry or adjust your focus prompt.",
        },
        { status: 502 }
      );
    }

    const sanitizedSvg = type === "graphic" ? sanitizeSvg(parsed.svgCode) : undefined;
    if (type === "graphic" && !sanitizedSvg) {
      return NextResponse.json(
        {
          error:
            "Studio could not produce a valid, safe vector diagram for this request. Please retry.",
        },
        { status: 502 }
      );
    }

    const artifact: StudioArtifact = {
      id: `studio-${type}-${Date.now()}`,
      type,
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : `RE Compass ${type.toUpperCase()}`,
      createdAt: new Date().toISOString(),
      sourceCount: activeSources.length,
      customizationSummary: formatCustomizationSummary(type, customization),
      customization,
      summarySections: Array.isArray(parsed.summarySections) ? parsed.summarySections : undefined,
      keyTakeaway: typeof parsed.keyTakeaway === "string" ? parsed.keyTakeaway : undefined,
      infographicStats: Array.isArray(parsed.infographicStats) ? parsed.infographicStats : undefined,
      infographicPillars: Array.isArray(parsed.infographicPillars)
        ? parsed.infographicPillars
        : undefined,
      tableHeaders: Array.isArray(parsed.tableHeaders) ? parsed.tableHeaders : undefined,
      tableRows: Array.isArray(parsed.tableRows) ? parsed.tableRows : undefined,
      svgCode: sanitizedSvg,
      graphicCaption: typeof parsed.graphicCaption === "string" ? parsed.graphicCaption : undefined,
    };

    return NextResponse.json({ artifact });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
