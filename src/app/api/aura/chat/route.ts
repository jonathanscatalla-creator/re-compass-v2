import { NextRequest, NextResponse } from "next/server";
import { Type, type Content } from "@google/genai";
import { buildAuraSystemPrompt } from "@/lib/gemini/auraPrompt";
import { parseAuraStructuredResponse } from "@/lib/gemini/auraResponse";
import { generateSimulatedAuraResponse } from "@/lib/gemini/auraDemoEngine";
import {
  callWithModelFallback,
  createGeminiClient,
  formatGeminiError,
  getGeminiApiKey,
  getGeminiModel,
} from "@/lib/gemini/client";
import type {
  AuraExecutionMode,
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
  mode?: AuraExecutionMode;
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
  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
    const {
      message,
      history = [],
      sources = [],
      lens = "general",
      language = "en",
      screening,
      mode = "auto",
    } = body;

    if (typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ error: "Please enter a question for Aura." }, { status: 400 });
    }

    if (!Array.isArray(sources) || sources.length === 0) {
      return NextResponse.json(
        { error: "Please check at least 1 source in the Sources panel to ground Aura's response." },
        { status: 400 }
      );
    }

    const activeSources = sources;
    const apiKey = getGeminiApiKey();
    const useDemoMode = mode === "demo" || (mode !== "live" && !apiKey);

    if (useDemoMode) {
      // Natural ~600ms simulated latency for live demo pacing
      await new Promise((resolve) => setTimeout(resolve, 600));
      const structured = generateSimulatedAuraResponse({
        message: message.trim(),
        sources: activeSources,
        lens,
        language,
        screening,
      });
      return NextResponse.json({
        structured,
        groundedSourceCount: activeSources.length,
        groundedSourceCodes: activeSources.map((s) => s.shortCode),
        mode: "demo" as const,
        hasApiKey: Boolean(apiKey),
      });
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured for Live API mode. Add a key or switch Aura Chat to Demo Simulation.",
        },
        { status: 503 }
      );
    }

    const model = getGeminiModel();
    const ai = createGeminiClient(apiKey);
    const systemInstruction = buildAuraSystemPrompt(lens, language, activeSources, screening);

    // Build structured multi-turn conversation history for Gemini (strictly alternating user/model)
    const contents: Content[] = [];
    for (const turn of (Array.isArray(history) ? history : []).slice(-10)) {
      const text = typeof turn?.text === "string" ? turn.text.trim() : "";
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

    const structured = parseAuraStructuredResponse(rawText, activeSources);

    return NextResponse.json({
      structured,
      groundedSourceCount: activeSources.length,
      groundedSourceCodes: activeSources.map((s) => s.shortCode),
      mode: "live" as const,
      hasApiKey: true,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
