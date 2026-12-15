import type {
  AuraCitation,
  AuraStructuredResponse,
  RegulatorySource,
} from "@/lib/types";

/**
 * Extracts clean JSON text from raw Gemini output, resilient to markdown code fences
 * or brief explanatory wrapper text around a JSON object.
 */
export function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  if (candidate.startsWith("{") && candidate.endsWith("}")) {
    return candidate;
  }

  const firstBrace = candidate.indexOf("{");
  if (firstBrace === -1) return candidate;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = firstBrace; i < candidate.length; i++) {
    const ch = candidate[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          return candidate.slice(firstBrace, i + 1);
        }
      }
    }
  }

  return candidate.slice(firstBrace);
}

/**
 * Strips any inline numeric citations [N] that fall outside the user's grounded
 * source indices (1..maxIndex) so ungrounded citations are never rendered.
 */
export function stripUngroundedInlineCitations(
  markdown: string,
  maxIndex: number
): string {
  if (!markdown) return "";
  return markdown
    .replace(/\[(\d+)\]/g, (full, numStr: string) => {
      const n = Number(numStr);
      if (Number.isInteger(n) && n >= 1 && n <= maxIndex) {
        return full;
      }
      return "";
    })
    .replace(/[ \t]+([.,;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Reconciles model-emitted citations strictly against the user's selected sources,
 * filtering out ungrounded inline [N] references and guaranteeing valid source links.
 */
export function reconcileGroundedCitations(
  rawCitations: Partial<AuraCitation>[] | undefined,
  answerMarkdown: string,
  activeSources: RegulatorySource[]
): { answerMarkdown: string; citations: AuraCitation[] } {
  const cleanedMarkdown = stripUngroundedInlineCitations(
    answerMarkdown,
    activeSources.length
  );

  const byId = new Map(
    activeSources.map((s, idx) => [s.id, { source: s, idx: idx + 1 }])
  );
  const byShortCode = new Map(
    activeSources.map((s, idx) => [
      String(s.shortCode || s.id).toLowerCase(),
      { source: s, idx: idx + 1 },
    ])
  );
  const resolvedByIndex = new Map<number, AuraCitation>();

  for (const raw of rawCitations || []) {
    if (!raw || typeof raw !== "object") continue;
    let matched: { source: RegulatorySource; idx: number } | undefined;

    if (
      typeof raw.index === "number" &&
      Number.isInteger(raw.index) &&
      raw.index >= 1 &&
      raw.index <= activeSources.length
    ) {
      matched = { source: activeSources[raw.index - 1], idx: raw.index };
    }
    if (!matched && typeof raw.sourceId === "string" && byId.has(raw.sourceId)) {
      matched = byId.get(raw.sourceId);
    }
    if (
      !matched &&
      typeof raw.shortCode === "string" &&
      byShortCode.has(raw.shortCode.toLowerCase())
    ) {
      matched = byShortCode.get(raw.shortCode.toLowerCase());
    }

    if (matched) {
      resolvedByIndex.set(matched.idx, {
        index: matched.idx,
        sourceId: matched.source.id,
        sourceTitle: matched.source.title,
        shortCode: matched.source.shortCode,
        excerpt:
          typeof raw.excerpt === "string" && raw.excerpt.trim()
            ? raw.excerpt.trim()
            : matched.source.summary,
      });
    }
  }

  const inlineMatches = cleanedMarkdown.matchAll(/\[(\d+)\]/g);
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

  const citations = Array.from(resolvedByIndex.values()).sort(
    (a, b) => a.index - b.index
  );

  return { answerMarkdown: cleanedMarkdown, citations };
}

/**
 * Parses raw Aura model output into a safe, strictly grounded AuraStructuredResponse.
 */
export function parseAuraStructuredResponse(
  rawText: string,
  activeSources: RegulatorySource[]
): AuraStructuredResponse {
  try {
    const jsonText = extractJsonObject(rawText);
    const parsed = JSON.parse(jsonText) as Partial<AuraStructuredResponse>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Non-object JSON payload");
    }

    const rawTone = parsed.visualSummary?.verdictTone;
    const verdictTone: AuraStructuredResponse["visualSummary"]["verdictTone"] =
      rawTone === "no_go" ||
      rawTone === "conditional" ||
      rawTone === "low_conflict" ||
      rawTone === "info"
        ? rawTone
        : "info";

    const rawAnswer =
      typeof parsed.answerMarkdown === "string" && parsed.answerMarkdown.trim()
        ? parsed.answerMarkdown
        : rawText;

    const { answerMarkdown, citations } = reconcileGroundedCitations(
      Array.isArray(parsed.citations) ? parsed.citations : [],
      rawAnswer,
      activeSources
    );

    const validShortCodes = new Set(activeSources.map((s) => s.shortCode));
    const groundedFrameworks = Array.isArray(parsed.frameworksReferenced)
      ? parsed.frameworksReferenced.filter(
          (fw): fw is string => typeof fw === "string" && validShortCodes.has(fw)
        )
      : [];
    const frameworksReferenced =
      groundedFrameworks.length > 0
        ? groundedFrameworks
        : citations.map((c) => c.shortCode);

    return {
      visualSummary: {
        verdictLabel:
          typeof parsed.visualSummary?.verdictLabel === "string" &&
          parsed.visualSummary.verdictLabel.trim()
            ? parsed.visualSummary.verdictLabel.trim()
            : "Regulatory Safeguards Guidance",
        verdictTone,
        localEcologicalReality:
          typeof parsed.visualSummary?.localEcologicalReality === "string" &&
          parsed.visualSummary.localEcologicalReality.trim()
            ? parsed.visualSummary.localEcologicalReality.trim()
            : "Grounded synthesis based strictly on your selected regulatory sources.",
        practicalNextStep:
          typeof parsed.visualSummary?.practicalNextStep === "string" &&
          parsed.visualSummary.practicalNextStep.trim()
            ? parsed.visualSummary.practicalNextStep.trim()
            : "Review the cited statutory provisions below and initiate early LGU/community consultation.",
      },
      multiFrameworkSynthesis:
        typeof parsed.multiFrameworkSynthesis === "boolean"
          ? parsed.multiFrameworkSynthesis
          : frameworksReferenced.length >= 2,
      frameworksReferenced,
      answerMarkdown,
      citations,
      followUpQuestions: Array.isArray(parsed.followUpQuestions)
        ? parsed.followUpQuestions
            .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
            .slice(0, 3)
        : [],
    };
  } catch {
    const { answerMarkdown, citations } = reconcileGroundedCitations(
      [],
      rawText,
      activeSources
    );
    const fallbackCitations =
      citations.length > 0
        ? citations
        : activeSources.map((s, idx) => ({
            index: idx + 1,
            sourceId: s.id,
            sourceTitle: s.title,
            shortCode: s.shortCode,
            excerpt: s.summary,
          }));
    return {
      visualSummary: {
        verdictLabel: "Grounded Guidance",
        verdictTone: "info",
        localEcologicalReality:
          "Synthesized strictly from your checked regulatory sources (indicative upstream guidance).",
        practicalNextStep:
          "Verify statutory requirements with DENR, DOE, NCIP, BFAR, or your host LGU.",
      },
      multiFrameworkSynthesis: activeSources.length >= 2,
      frameworksReferenced: fallbackCitations.slice(0, 4).map((s) => s.shortCode),
      answerMarkdown,
      citations: fallbackCitations,
    };
  }
}
