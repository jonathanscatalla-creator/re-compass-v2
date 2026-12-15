import { NextRequest, NextResponse } from "next/server";
import { Type, type Content } from "@google/genai";
import { buildAuraSystemPrompt } from "@/lib/gemini/auraPrompt";
import {
  callWithModelFallback,
  createGeminiClient,
  formatGeminiError,
  getGeminiApiKey,
  getGeminiModel,
} from "@/lib/gemini/client";
import type {
  AuraCitation,
  AuraStructuredResponse,
  RegulatorySource,
  ScreeningResult,
  StakeholderLens,
  SupportedLanguage,
} from "@/lib/types";

interface ChatRequestBody {
  message: string;
  history?: { role: "user" | "assistant"; text: string }[];
  sources: RegulatorySource[];
  lens: StakeholderLens;
  language: SupportedLanguage;
  screening?: ScreeningResult | null;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}

/**
 * Reconciles model-emitted citations strictly against the user's selected sources,
 * preventing hallucinated source IDs and guaranteeing every inline [N] badge resolves.
 */
function reconcileGroundedCitations(
  rawCitations: Partial<AuraCitation>[] | undefined,
  answerMarkdown: string,
  activeSources: RegulatorySource[]
): AuraCitation[] {
  const byId = new Map(activeSources.map((s, idx) => [s.id, { source: s, idx: idx + 1 }]));
  const byShortCode = new Map(
    activeSources.map((s, idx) => [
      String(s.shortCode || s.id).toLowerCase(),
      { source: s, idx: idx + 1 },
    ])
  );
  const resolvedByIndex = new Map<number, AuraCitation>();

  for (const raw of rawCitations || []) {
    let matched: { source: RegulatorySource; idx: number } | undefined;

    if (typeof raw.index === "number" && raw.index >= 1 && raw.index <= activeSources.length) {
      matched = { source: activeSources[raw.index - 1], idx: raw.index };
    }
    if (!matched && raw.sourceId && byId.has(raw.sourceId)) {
      matched = byId.get(raw.sourceId);
    }
    if (!matched && raw.shortCode && byShortCode.has(raw.shortCode.toLowerCase())) {
      matched = byShortCode.get(raw.shortCode.toLowerCase());
    }

    if (matched) {
      resolvedByIndex.set(matched.idx, {
        index: matched.idx,
        sourceId: matched.source.id,
        sourceTitle: matched.source.title,
        shortCode: matched.source.shortCode,
        excerpt: raw.excerpt?.trim() || matched.source.summary,
      });
    }
  }

  // Ensure every inline [N] reference used in answerMarkdown is represented in citations
  const inlineMatches = answerMarkdown.matchAll(/\[(\d+)\]/g);
  for (const m of inlineMatches) {
    const num = Number(m[1]);
    if (num >= 1 && num <= activeSources.length && !resolvedByIndex.has(num)) {
      const src = activeSources[num - 1];
      resolvedByIndex.set(num, {
        index: num,
        sourceId: src.id,
        sourceTitle: src.title,
        shortCode: src.shortCode,
        excerpt: src.summary,
      });
    }
  }

  return Array.from(resolvedByIndex.values()).sort((a, b) => a.index - b.index);
}

const AURA_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    visualSummary: {
      type: Type.OBJECT,
      properties: {
        verdictLabel: { type: Type.STRING },
        verdictTone: { type: Type.STRING },
        localEcologicalReality: { type: Type.STRING },
        practicalNextStep: { type: Type.STRING },
      },
      required: ["verdictLabel", "verdictTone", "localEcologicalReality", "practicalNextStep"],
    },
    multiFrameworkSynthesis: { type: Type.BOOLEAN },
    frameworksReferenced: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    answerMarkdown: { type: Type.STRING },
    citations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          index: { type: Type.INTEGER },
          sourceId: { type: Type.STRING },
          sourceTitle: { type: Type.STRING },
          shortCode: { type: Type.STRING },
          excerpt: { type: Type.STRING },
        },
        required: ["index", "sourceId", "sourceTitle", "shortCode", "excerpt"],
      },
    },
    followUpQuestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    "visualSummary",
    "multiFrameworkSynthesis",
    "frameworksReferenced",
    "answerMarkdown",
    "citations",
  ],
};

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatRequestBody;
    const {
      message,
      history = [],
      sources = [],
      lens = "general",
      language = "en",
      screening,
    } = body;

    if (!message?.trim()) {
      return NextResponse.json({ error: "Please enter a question for Aura." }, { status: 400 });
    }

    if (sources.length === 0) {
      return NextResponse.json(
        { error: "Please check at least 1 source in the Sources panel to ground Aura's response." },
        { status: 400 }
      );
    }

    const activeSources = sources;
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

    const model = getGeminiModel();
    const ai = createGeminiClient(apiKey);
    const systemInstruction = buildAuraSystemPrompt(lens, language, activeSources, screening);

    // Build structured multi-turn conversation history for Gemini (strictly alternating user/model)
    const contents: Content[] = [];
    for (const turn of history.slice(-10)) {
      const text = turn.text?.trim();
      if (!text) continue;
      const role = turn.role === "assistant" ? "model" : "user";
      if (contents.length === 0 && role === "model") continue;
      const prev = contents[contents.length - 1];
      if (prev && prev.role === role && prev.parts) {
        prev.parts.push({ text: text.slice(0, 6000) });
      } else {
        contents.push({
          role,
          parts: [{ text: text.slice(0, 6000) }],
        });
      }
    }
    const prevLast = contents[contents.length - 1];
    if (prevLast && prevLast.role === "user" && prevLast.parts) {
      prevLast.parts.push({ text: message.trim() });
    } else {
      contents.push({
        role: "user",
        parts: [{ text: message.trim() }],
      });
    }

    const response = await callWithModelFallback(model, (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: AURA_RESPONSE_SCHEMA,
        },
      })
    );

    const rawText = (response.text || "").trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "Aura received an empty response from Gemini. Please retry your question." },
        { status: 502 }
      );
    }
    let structured: AuraStructuredResponse;

    try {
      const parsed = JSON.parse(stripJsonFences(rawText)) as Partial<AuraStructuredResponse>;
      const rawTone = parsed.visualSummary?.verdictTone;
      const verdictTone: AuraStructuredResponse["visualSummary"]["verdictTone"] =
        rawTone === "no_go" ||
        rawTone === "conditional" ||
        rawTone === "low_conflict" ||
        rawTone === "info"
          ? rawTone
          : "info";

      const answerMarkdown = parsed.answerMarkdown || rawText;
      const verifiedCitations = reconcileGroundedCitations(
        parsed.citations,
        answerMarkdown,
        activeSources
      );
      const validShortCodes = new Set(activeSources.map((s) => s.shortCode));
      const groundedFrameworks = Array.isArray(parsed.frameworksReferenced)
        ? parsed.frameworksReferenced.filter((fw) => validShortCodes.has(fw))
        : [];
      const frameworksReferenced =
        groundedFrameworks.length > 0
          ? groundedFrameworks
          : verifiedCitations.map((c) => c.shortCode);

      structured = {
        visualSummary: {
          verdictLabel: parsed.visualSummary?.verdictLabel || "Regulatory Safeguards Guidance",
          verdictTone,
          localEcologicalReality:
            parsed.visualSummary?.localEcologicalReality ||
            "Grounded synthesis based strictly on your selected regulatory sources.",
          practicalNextStep:
            parsed.visualSummary?.practicalNextStep ||
            "Review the cited statutory provisions below and initiate early LGU/community consultation.",
        },
        multiFrameworkSynthesis:
          typeof parsed.multiFrameworkSynthesis === "boolean"
            ? parsed.multiFrameworkSynthesis
            : frameworksReferenced.length >= 2,
        frameworksReferenced,
        answerMarkdown,
        citations: verifiedCitations,
        followUpQuestions: Array.isArray(parsed.followUpQuestions)
          ? parsed.followUpQuestions.filter((q) => typeof q === "string" && q.trim()).slice(0, 3)
          : [],
      };
    } catch {
      const fallbackCitations = reconcileGroundedCitations([], rawText, activeSources);
      structured = {
        visualSummary: {
          verdictLabel: "Grounded Guidance",
          verdictTone: "info",
          localEcologicalReality: "Synthesized strictly from your checked regulatory sources.",
          practicalNextStep: "Verify statutory requirements with the relevant lead agency.",
        },
        multiFrameworkSynthesis: activeSources.length >= 2,
        frameworksReferenced: (fallbackCitations.length > 0
          ? fallbackCitations
          : activeSources.slice(0, 4)
        ).map((s) => s.shortCode),
        answerMarkdown: rawText,
        citations:
          fallbackCitations.length > 0
            ? fallbackCitations
            : activeSources.map((s, idx) => ({
                index: idx + 1,
                sourceId: s.id,
                sourceTitle: s.title,
                shortCode: s.shortCode,
                excerpt: s.summary,
              })),
      };
    }

    return NextResponse.json({
      structured,
      groundedSourceCount: activeSources.length,
      groundedSourceCodes: activeSources.map((s) => s.shortCode),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
