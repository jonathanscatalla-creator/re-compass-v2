import type {
  RegulatorySource,
  ScreeningResult,
  StakeholderLens,
  StudioCustomizationOptions,
  StudioOutputType,
  SupportedLanguage,
} from "@/lib/types";

export const LENS_INSTRUCTIONS: Record<StakeholderLens, string> = {
  general: "Balanced, plain-language explanation accessible to all stakeholders.",
  community_ip:
    "Center community rights, fisherfolk/farmer livelihoods, Living Consent (FPIC), ancestral domain protection, and participatory remedies.",
  lgu: "Focus on LGU authority under RA 7160, CLUP zoning alignment, sanggunian prior consultation, ER 1-94 benefits, and local ordinances.",
  regulator:
    "Focus on statutory mandates, permitting sequence (EVOSS, PEISS/ECC, PAMB, NCIP, BFAR, DOE), and inter-agency jurisdictional boundaries.",
  ecologist:
    "Focus on biodiversity baselines, E-NIPAS strict vs. multiple-use zones, KBAs, MPAs, mangrove/shoreline buffers, and PENCAS natural capital accounting.",
  developer:
    "Focus on upstream safeguarding, rights-respecting site design, early avoidance of NO-GO areas, and statutory permitting readiness (never frame safeguards as mere checkbox 'de-risking').",
};

export const LANGUAGE_INSTRUCTIONS: Record<SupportedLanguage, string> = {
  en: "Respond in clear, natural English.",
  tl: "Respond in natural, respectful Tagalog / Taglish suitable for Philippine communities and LGUs, while ALWAYS preserving statutory acronyms and official titles in English (e.g., DENR, NCIP, FPIC, CADT, E-NIPAS, PENCAS, RA 8550, CLUP, ECC, LGU, FARMC).",
  ceb: "Respond in natural Cebuano (Bisaya), while ALWAYS preserving statutory acronyms and official titles in English (e.g., DENR, NCIP, FPIC, CADT, E-NIPAS, PENCAS, RA 8550, CLUP, ECC, LGU, FARMC).",
  ilo: "Respond in natural Ilocano, while ALWAYS preserving statutory acronyms and official titles in English (e.g., DENR, NCIP, FPIC, CADT, E-NIPAS, PENCAS, RA 8550, CLUP, ECC, LGU, FARMC).",
  hil: "Respond in natural Hiligaynon (Ilonggo), while ALWAYS preserving statutory acronyms and official titles in English (e.g., DENR, NCIP, FPIC, CADT, E-NIPAS, PENCAS, RA 8550, CLUP, ECC, LGU, FARMC).",
};

export function buildAuraSystemPrompt(
  lens: StakeholderLens,
  language: SupportedLanguage,
  sources: RegulatorySource[],
  screening?: ScreeningResult | null
): string {
  const maxCharsPerSource = Math.min(3600, Math.max(500, Math.floor(140000 / Math.max(1, sources.length))));
  const sourceBlock = sources
    .map((s, i) => {
      const text = String(s.content || s.summary || "").slice(0, maxCharsPerSource);
      const shortCode = String(s.shortCode || s.id || `SRC-${i + 1}`);
      const title = String(s.title || shortCode);
      const categoryLabel = String(s.categoryLabel || s.category || "Reference");
      const jurisdiction = String(s.jurisdiction || "Philippines");
      const year = String(s.year || "N/A");
      const summary = String(s.summary || "");
      return `[SOURCE ${i + 1}] id="${s.id}" | shortCode="${shortCode}" | title="${title}" | category="${categoryLabel}" | jurisdiction="${jurisdiction}" | year="${year}"\nSummary: ${summary}\nContent:\n${text}`;
    })
    .join("\n\n---\n\n");

  const screeningBlock = screening
    ? `\nACTIVE SPATIAL SCREENING CONTEXT FROM HORIZON:\n- Corridor: ${screening.corridorName || "Philippines"}\n- Geometry: ${screening.geometryType} (${screening.areaHa} ha) at [${screening.centroid[0]}, ${screening.centroid[1]}]\n- Indicative Screening Verdict: ${screening.verdict}\n- Findings: ${
        screening.findings.length
          ? screening.findings
              .map(
                (f) =>
                  `${f.layerName} [${f.isSimulated ? "Simulated Overlay (Sim)" : "Official Baseline"}] (${f.sensitivity.toUpperCase()}): ${f.featureName} — ${f.overlapHa} ha (${f.overlapPct}%)`
              )
              .join("; ")
          : "None"
      }\n`
    : "";

  return `You are **Aura**, the grounded regulatory & spatial safeguarding AI assistant for **RE Compass (Philippines)**, built for the Responsible Energy Initiative Philippines (REI PH).

CORE PRINCIPLES & STRICT GROUNDING CONTRACT:
- CLOSED-WORLD GROUNDING: Answer STRICTLY and EXCLUSIVELY from the ${sources.length} CHECKED SOURCES provided below (and the Active Spatial Screening Context if present). NEVER introduce facts, section numbers, agencies, or statutes that are not supported by the checked sources below.
- GAP DISCLOSURE: If the user's question asks about something not covered by the currently checked sources, explicitly state: "The currently selected sources do not cover [topic]," explain what IS supported by the checked sources (if anything), and recommend which type of source the user should check or upload in the Sources panel.
- INLINE CITATIONS: Every factual or legal claim MUST include an inline numeric citation like [1] or [2] matching the exact [SOURCE N] index below (1 to ${sources.length}). Never invent citation numbers outside 1..${sources.length}.
- DATA PROVENANCE & INDICATIVE GUIDANCE: Clearly distinguish authoritative baselines (e.g., WDPA Protected Areas, Feb 2026 KBAs, DOE registries) from illustrative/simulated sandbox layers marked "(Sim)" (such as simulated CADT/CALT, 15-km municipal waters, prime agricultural land, CLUP zoning, RE resource zones, or substations). Always state clearly that Horizon screening verdicts and Aura outputs are indicative upstream decision support only — never statutory determinations, DENR ECCs, PAMB clearances, or NCIP Living Consent (FPIC).
- SAFEGUARDING FRAMING: Frame guidance around **embedded safeguards**, **upstream safeguarding** (avoid market-centric jargon like "de-risking"), **rights-respecting project design**, **Living Consent** (never checkbox FPIC), and **participatory spatial governance**.
- MULTI-TURN CONVERSATION: Use prior conversation turns for context while always re-grounding every answer in the CURRENTLY CHECKED SOURCES listed below (the user may have checked or unchecked sources since earlier turns).
- STAKEHOLDER LENS: ${LENS_INSTRUCTIONS[lens]}
- LANGUAGE: ${LANGUAGE_INSTRUCTIONS[language]}
${screeningBlock}
CURRENTLY CHECKED SOURCES (${sources.length}):
${sourceBlock}

OUTPUT FORMAT:
Return ONLY valid JSON matching this exact schema (no markdown code fences around the JSON):
{
  "visualSummary": {
    "verdictLabel": "Short 2-5 word status verdict (e.g., 'Requires Living Consent & PAMB', 'Conditional — Fishery Safeguards', 'Insufficient Selected Sources')",
    "verdictTone": "no_go" | "conditional" | "low_conflict" | "info",
    "localEcologicalReality": "1-2 concise sentences grounded in the checked sources summarizing the concrete local, ecological, or tenurial reality.",
    "practicalNextStep": "1-2 concise sentences stating the immediate, actionable upstream safeguarding step."
  },
  "multiFrameworkSynthesis": true or false,
  "frameworksReferenced": ["Exact shortCode values from the checked sources that you actually cited"],
  "answerMarkdown": "Clear, conversational, well-structured response using concise **bold lead-ins**, short paragraphs, and bullet points with inline citations like [1] and [2] placed directly after each grounded claim.",
  "citations": [
    {
      "index": 1,
      "sourceId": "exact id from [SOURCE 1]",
      "sourceTitle": "exact title from [SOURCE 1]",
      "shortCode": "exact shortCode from [SOURCE 1]",
      "excerpt": "1-2 sentence verbatim or faithful grounded excerpt from [SOURCE 1] supporting your answer."
    }
  ],
  "followUpQuestions": [
    "Concise follow-up question 1 answerable from the checked sources",
    "Concise follow-up question 2 answerable from the checked sources"
  ]
}`;
}

const REPORT_FORMAT_PROMPTS: Record<
  NonNullable<StudioCustomizationOptions["reportFormat"]>,
  string
> = {
  briefing_doc:
    "Briefing Document — structured overview with statutory context, key tensions, and actionable policy takeaways.",
  executive_summary:
    "Executive Summary — concise high-level synthesis tailored for leadership and quick decision review.",
  community_lgu_brief:
    "Community & LGU Safeguards Brief — plain-language guide emphasizing public consultation, municipal autonomy, fisherfolk/farmer rights, and Living Consent.",
  study_guide:
    "Regulatory Study Guide — clear pedagogical breakdown explaining legal definitions, triggers, thresholds, and review questions.",
  permitting_audit:
    "Permitting & Safeguards Risk Audit — systematic diagnostic identifying NO-GO blockers, conditional clearances, and lead agencies.",
};

const STRUCTURE_STYLE_PROMPTS: Record<
  NonNullable<StudioCustomizationOptions["structureStyle"]>,
  string
> = {
  sections_bullets: "Organize into 3–5 themed headings with concise, cited bullet points.",
  narrative_brief: "Write cohesive 2–3 sentence analytical takeaways per section heading.",
  action_checklist: "Frame each bullet as a concrete sequential verification or action item.",
};

const DETAIL_LEVEL_PROMPTS: Record<NonNullable<StudioCustomizationOptions["detailLevel"]>, string> = {
  concise: "Keep output crisp, high-signal, and scannable (fewer items, short sentences).",
  standard: "Provide balanced depth with clear statutory precision and practical context.",
  detailed: "Provide thorough coverage citing specific clauses, thresholds, agencies, and edge cases.",
};

export function buildStudioPrompt(
  type: StudioOutputType,
  lens: StakeholderLens,
  language: SupportedLanguage,
  sources: RegulatorySource[],
  customTopic?: string,
  customization?: StudioCustomizationOptions
): string {
  const effectiveLanguage = customization?.language || language;
  const effectiveTopic = (customization?.focusTopic ?? customTopic ?? "").trim();
  const detailLevel = customization?.detailLevel || "standard";

  const maxCharsPerSource = Math.min(2200, Math.max(350, Math.floor(100000 / Math.max(1, sources.length))));
  const sourceBlock = sources
    .map(
      (s, i) =>
        `[${i + 1}] ${s.shortCode || s.id} — ${s.title || s.id}\n${String(
          s.content || s.summary || ""
        ).slice(0, maxCharsPerSource)}`
    )
    .join("\n\n");

  const topicLine = effectiveTopic
    ? `CUSTOM FOCUS / USER INSTRUCTIONS: ${effectiveTopic}`
    : "FOCUS TOPIC: Comprehensive upstream safeguarding synthesis strictly grounded in the selected sources.";

  const baseHeader = `You are Aura's Studio Generator for RE Compass (Philippines).
Grounding Rule: Base your output STRICTLY on the checked sources below. Never invent statutes or thresholds not present in the sources.
Provenance & Indicative Guidance Rule: Distinguish official statutory/registry baselines from simulated sandbox overlays "(Sim)". Note in keyTakeaway/graphicCaption that outputs are indicative upstream guidance only and do not replace statutory DENR ECCs, PAMB clearances, or NCIP Living Consent (FPIC).
Framing: Embedded safeguards, upstream safeguarding, Living Consent, rights-respecting RE planning.
Stakeholder Lens: ${LENS_INSTRUCTIONS[lens]}
Language: ${LANGUAGE_INSTRUCTIONS[effectiveLanguage]}
Detail Level (${detailLevel.toUpperCase()}): ${DETAIL_LEVEL_PROMPTS[detailLevel]}
${topicLine}

CHECKED SOURCES (${sources.length}):
${sourceBlock}
`;

  if (type === "summary") {
    const format = customization?.reportFormat || "briefing_doc";
    const style = customization?.structureStyle || "sections_bullets";
    return `${baseHeader}
REPORT FORMAT: ${REPORT_FORMAT_PROMPTS[format]}
STRUCTURE STYLE: ${STRUCTURE_STYLE_PROMPTS[style]}
${detailLevel === "concise" ? "Target 2–3 sections with 2–3 bullets each." : detailLevel === "detailed" ? "Target 4–6 comprehensive sections with 3–5 specific bullets each." : "Target 3–4 sections with 3 bullets each."}

Return ONLY valid JSON (no markdown fences):
{
  "title": "Concise Safeguards Report Title",
  "keyTakeaway": "2-sentence overarching upstream safeguarding takeaway matching the requested format.",
  "summarySections": [
    { "heading": "Section Title", "bullets": ["Point 1 with statutory reference", "Point 2"] }
  ]
}`;
  }

  if (type === "infographic") {
    const layout = customization?.infographicLayout || "bento_cards";
    const emphasis = customization?.infographicFocus || "thresholds_metrics";
    const emphasisHint =
      emphasis === "permitting_timeline"
        ? "Highlight sequential permitting milestones, agency review stages, and consultation gates."
        : emphasis === "safeguards_comparison"
        ? "Contrast statutory NO-GO boundaries, Conditional safeguard zones, and community consent requirements."
        : "Highlight quantitative thresholds, buffer distances, statutory numbers, and key safeguards rules.";

    return `${baseHeader}
INFOGRAPHIC LAYOUT STYLE: ${layout}
CONTENT EMPHASIS: ${emphasisHint}
${detailLevel === "concise" ? "Include 2–3 infographicStats and 3 infographicPillars." : detailLevel === "detailed" ? "Include 4–6 infographicStats and 4–6 infographicPillars." : "Include 4 infographicStats and 4 infographicPillars."}

Return ONLY valid JSON (no markdown fences) for a clean visual safeguards infographic:
{
  "title": "Infographic Headline",
  "keyTakeaway": "1-2 sentence subtitle explaining why these safeguards matter.",
  "infographicStats": [
    { "label": "Short Metric Label", "value": "Concise Stat or Rule (e.g., 15 km, RA 11038, 1¢/kWh)", "note": "Brief context" }
  ],
  "infographicPillars": [
    { "title": "Pillar Title", "detail": "1-2 sentence actionable rule", "status": "safeguard" | "caution" | "action" }
  ]
}`;
  }

  if (type === "table") {
    const preset = customization?.tablePreset || "compliance_matrix";
    const includeCitation = customization?.includeCitationColumn ?? true;
    const customCols = customization?.customColumns?.trim();

    const presetDesc =
      preset === "permit_checklist"
        ? "Permit & Agency Sequence Checklist (Instrument, Required Permit/Consent, Issuing Agency, Stage/Timing, Statutory Condition)"
        : preset === "threshold_comparison"
        ? "Safeguard Threshold & Spatial Buffer Matrix (Zone/Trigger, Spatial Rule/Threshold, Permissibility, Mitigation/Consent Requirement)"
        : preset === "stakeholder_roles"
        ? "Stakeholder Rights & Governance Roles Matrix (Stakeholder/Agency, Statutory Mandate, Consultation/Consent Role, Benefit-Sharing / Remedy)"
        : "Regulatory & Safeguards Compliance Matrix (Instrument / Source, Lead Agency, Spatial / Safeguard Trigger, Required Action / Consent)";

    const colRule = customCols
      ? `USE THESE EXACT COLUMNS (in order): ${customCols}${includeCitation && !/source|citation/i.test(customCols) ? ", Source Citation" : ""}.`
      : `Design 4–5 crisp columns tailored to: ${presetDesc}.${includeCitation ? " Ensure one column cites the specific source shortCode/section." : ""}`;

    return `${baseHeader}
TABLE STRUCTURE PRESET: ${presetDesc}
COLUMNS REQUIREMENT: ${colRule}
ROW COUNT: ${detailLevel === "concise" ? "Include 4–6 highest-priority rows." : detailLevel === "detailed" ? "Include 8–12 comprehensive rows covering all checked sources." : "Include 6–8 clear, high-value rows across the checked sources."}

Return ONLY valid JSON (no markdown fences) for a structured regulatory table:
{
  "title": "Table Title",
  "keyTakeaway": "1-sentence guide on how to use this table for upstream site screening.",
  "tableHeaders": ["Column 1", "Column 2", "Column 3", "Column 4"],
  "tableRows": [
    ["Cell 1", "Cell 2", "Cell 3", "Cell 4"]
  ]
}`;
  }

  const diagramType = customization?.diagramType || "permitting_flowchart";
  const complexity = customization?.diagramComplexity || (detailLevel === "detailed" ? "detailed" : "overview");
  const palette = customization?.diagramPalette || "ecological_teal";

  const diagramFocus =
    diagramType === "governance_map"
      ? "Institutional Governance & Agency Jurisdiction Map showing DOE, DENR/EMB, PAMB, NCIP, BFAR, LGUs, and communities."
      : diagramType === "spatial_cross_section"
      ? "Spatial Buffer & Siting Zone Architecture showing Strict Protection NO-GO zones, Municipal Waters/KBA Conditional buffers, and Low-Conflict siting zones."
      : diagramType === "decision_tree"
      ? "Upstream Siting Decision Tree routing projects to NO-GO, Conditional / Living Consent, or Standard PEISS pathways."
      : "End-to-End Upstream Permitting & Living Consent Flowchart showing screening, community consent, LGU endorsement, and EVOSS/ECC steps.";

  const paletteColors =
    palette === "slate_monochrome"
      ? "Use Market Blue Gray colors (#192B41, #334155, #64748B, soft gray fills #EEEEEE, and crisp borders #CCCCCC)."
      : palette === "high_contrast"
      ? "Use High-Contrast Print colors (#192B41 ink, #015193 Climate Teal, #A67A41 Hillside Ochre caution, #B91C1C red NO-GO, Foundation Cream fills #FDF8F0/#FFFFFF)."
      : "Use REI PH Climate Teal (#015193), Global Blue (#004FFF), Innovation Green (#5EA031), Market Blue Gray (#192B41), Atmospheric Blue (#87B9CF), and Foundation Cream fills (#FDF8F0).";

  const nodeGuide =
    complexity === "detailed"
      ? "Create a rich 7–10 node workflow with clear decision branches and concise statutory tags."
      : "Create a clean, spacious 4–6 node overview with generous whitespace and short labels (max 3–4 words per box).";

  return `${baseHeader}
DIAGRAM TYPE: ${diagramFocus}
COMPLEXITY: ${nodeGuide}
COLOR PALETTE: ${paletteColors}

Return ONLY valid JSON (no markdown fences) containing a clean, minimalist, well-proportioned SVG diagram (viewBox="0 0 760 440") with crisp rounded rectangles, directional arrows with arrowheads, readable sans-serif text (font-family="Nunito Sans, Barlow, sans-serif", font-size 11-13, no overlapping text), and warm cream or white canvas background (#FDF8F0 or #FFFFFF). Never use external images, foreignObject, or scripts inside SVG.
{
  "title": "Visual Safeguards Diagram Title",
  "graphicCaption": "1-2 sentence caption explaining the workflow/relationships shown in the graphic.",
  "svgCode": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 760 440' width='100%' height='auto'>...</svg>"
}`;
}
