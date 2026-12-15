import { reconcileGroundedCitations } from "@/lib/gemini/auraResponse";
import type {
  AuraCitation,
  AuraStructuredResponse,
  AuraVisualSummary,
  RegulatorySource,
  ScreeningResult,
  StakeholderLens,
  SupportedLanguage,
} from "@/lib/types";

interface DemoEngineParams {
  message: string;
  sources: RegulatorySource[];
  lens: StakeholderLens;
  language: SupportedLanguage;
  screening?: ScreeningResult | null;
}

type TopicIntent =
  | "ra9513_vs_enipas"
  | "screening_context"
  | "fisheries_coastal_fpv"
  | "ancestral_fpic_community"
  | "pencas_natural_capital"
  | "permitting_evoss_grid"
  | "uploaded_source"
  | "general_synthesis";

const LENS_FRAMING: Record<
  StakeholderLens,
  { label: string; guidance: string; nextStep: string }
> = {
  general: {
    label: "Balanced Safeguards Overview",
    guidance:
      "Balances national clean energy acceleration with ecological protection, municipal fishery rights, and community consent.",
    nextStep:
      "Cross-check candidate project footprints in Horizon against official baselines and simulated overlays before initiating formal permitting.",
  },
  community_ip: {
    label: "Community & IP Rights Lens",
    guidance:
      "Prioritizes Living Consent (FPIC), ancestral domain integrity, artisanal fisherfolk and farmer livelihoods, and ER 1-94 host-community equity.",
    nextStep:
      "Convene early community assemblies, verify CADT/CALT overlaps with NCIP, and confirm FARMC consultation records before any site commitment.",
  },
  lgu: {
    label: "LGU / MPDO Governance Lens",
    guidance:
      "Emphasizes Sanggunian prior consultation under RA 7160, Comprehensive Land Use Plan (CLUP) zoning alignment, municipal waters authority, and ER 1-94 host benefits.",
    nextStep:
      "Verify CLUP zoning classification, check municipal fishery ordinances, and schedule formal Sanggunian and LDC public hearings.",
  },
  regulator: {
    label: "Regulator & Statutory Sequencing Lens",
    guidance:
      "Focuses on lead-agency jurisdiction across DOE, DENR-EMB, DENR-BMB/PAMB, NCIP, BFAR, and LGUs alongside statutory EVOSS timelines.",
    nextStep:
      "Confirm strict-protection vs. multiple-use zone eligibility first so EVOSS permitting clocks do not stall over non-waivable statutory exclusions.",
  },
  ecologist: {
    label: "Ecological & Natural Capital Lens",
    guidance:
      "Centers E-NIPAS strict protection zones, Key Biodiversity Areas (KBAs), coral/mangrove shoreline buffers, and RA 11995 (PENCAS) ecosystem accounting.",
    nextStep:
      "Commission seasonal biodiversity and bathymetric/habitat baseline surveys covering buffers, wildlife corridors, and cumulative basin impacts.",
  },
  developer: {
    label: "Upstream Safeguards Design Lens",
    guidance:
      "Uses early spatial exclusion and rights-respecting site design so projects avoid NO-GO ecological cores and build durable social license upstream.",
    nextStep:
      "Re-site project boundaries away from SPZ/KBA cores, budget early Living Consent and community benefit-sharing, and verify grid capacity early.",
  },
};

const LANGUAGE_WRAPPER: Record<
  SupportedLanguage,
  {
    noticePrefix: string;
    introPrefix: string;
    lensHeading: string;
    indicativeNote: string;
  }
> = {
  en: {
    noticePrefix: "Demo Simulation (Grounded in Checked Sources)",
    introPrefix: "Synthesized strictly from your selected regulatory sources",
    lensHeading: "Stakeholder Lens Perspective",
    indicativeNote:
      "*Note (Demo Simulation): Indicative upstream decision support only — not a statutory determination, DENR ECC, PAMB clearance, or NCIP Living Consent (FPIC).*",
  },
  tl: {
    noticePrefix: "Demo Simulation — Gabay sa Napiling Sources",
    introPrefix: "Batay lamang sa mga naka-check na regulatory sources",
    lensHeading: "Pananaw para sa Napiling Stakeholder Lens",
    indicativeNote:
      "*Paalala (Demo Simulation): Ang output na ito ay indicative upstream guidance lamang at hindi pumapalit sa opisyal na DENR ECC, PAMB clearance, o NCIP Living Consent (FPIC).*",
  },
  ceb: {
    noticePrefix: "Demo Simulation — Base sa Napiling Sources",
    introPrefix: "Gibase lamang sa imong gipiling regulatory sources",
    lensHeading: "Panglantaw sa Napiling Stakeholder Lens",
    indicativeNote:
      "*Pahimangno (Demo Simulation): Kini indicative upstream decision support lamang — dili opisyal nga DENR ECC, PAMB clearance, o NCIP Living Consent (FPIC).*",
  },
  ilo: {
    noticePrefix: "Demo Simulation — Naibatay kadagiti Napili a Sources",
    introPrefix: "Naibatay laeng kadagiti napili a regulatory sources",
    lensHeading: "Pannakaimatang ti Stakeholder Lens",
    indicativeNote:
      "*Palagip (Demo Simulation): Daytoy ket indicative upstream guidance laeng ket saan a sukat ti opisyal a DENR ECC, PAMB clearance, wenno NCIP Living Consent (FPIC).*",
  },
  hil: {
    noticePrefix: "Demo Simulation — Base sa Napilian nga Sources",
    introPrefix: "Ginbase lang sa mga napilian nga regulatory sources",
    lensHeading: "Paglantaw sang Stakeholder Lens",
    indicativeNote:
      "*Pahanumdom (Demo Simulation): Indicative upstream decision support lang ini kag indi opisyal nga DENR ECC, PAMB clearance, ukon NCIP Living Consent (FPIC).*",
  },
};

function findSourceIndex(
  sources: RegulatorySource[],
  idOrPrefixes: string[]
): number | null {
  for (const needle of idOrPrefixes) {
    const idx = sources.findIndex(
      (s) =>
        s.id === needle ||
        s.id.startsWith(needle) ||
        s.shortCode.toLowerCase().includes(needle.toLowerCase())
    );
    if (idx !== -1) return idx + 1;
  }
  return null;
}

function tag(index: number | null): string {
  return index ? ` [${index}]` : "";
}

function detectTopicIntent(
  message: string,
  sources: RegulatorySource[],
  screening?: ScreeningResult | null
): TopicIntent {
  const q = message.toLowerCase();

  const mentions9513 = q.includes("9513") || q.includes("renewable energy act");
  const mentionsEnipas =
    q.includes("11038") ||
    q.includes("enipas") ||
    q.includes("nipas") ||
    q.includes("protected area") ||
    q.includes("pamb") ||
    q.includes("strict protection");

  if (
    (mentions9513 && mentionsEnipas) ||
    (mentionsEnipas && (q.includes("siting") || q.includes("safeguard") || q.includes("compare")))
  ) {
    return "ra9513_vs_enipas";
  }

  if (
    screening &&
    (q.includes("screen") ||
      q.includes("polygon") ||
      q.includes("site") ||
      q.includes("area") ||
      q.includes("verdict") ||
      q.includes("overlap") ||
      q.includes("pin") ||
      q.includes("corridor"))
  ) {
    return "screening_context";
  }

  if (
    q.includes("8550") ||
    q.includes("10654") ||
    q.includes("fisher") ||
    q.includes("municipal water") ||
    q.includes("15 km") ||
    q.includes("15-km") ||
    q.includes("floating") ||
    q.includes("laguna") ||
    q.includes("2023-08") ||
    q.includes("2024-05") ||
    q.includes("farmc") ||
    q.includes("shoreline") ||
    q.includes("coastal")
  ) {
    return "fisheries_coastal_fpv";
  }

  if (
    q.includes("fpic") ||
    q.includes("living consent") ||
    q.includes("cadt") ||
    q.includes("calt") ||
    q.includes("ancestral") ||
    q.includes("indigenous") ||
    q.includes("ncip") ||
    q.includes("er 1-94") ||
    q.includes("benefit-sharing") ||
    q.includes("livelihood")
  ) {
    return "ancestral_fpic_community";
  }

  if (
    q.includes("11995") ||
    q.includes("pencas") ||
    q.includes("natural capital") ||
    q.includes("ecosystem account") ||
    q.includes("kba") ||
    q.includes("biodiversity")
  ) {
    return "pencas_natural_capital";
  }

  if (
    q.includes("11234") ||
    q.includes("evoss") ||
    q.includes("9136") ||
    q.includes("epira") ||
    q.includes("11646") ||
    q.includes("microgrid") ||
    q.includes("permit") ||
    q.includes("checklist") ||
    q.includes("timeline") ||
    q.includes("sequence") ||
    q.includes("agency") ||
    q.includes("no-go") ||
    q.includes("restriction")
  ) {
    return "permitting_evoss_grid";
  }

  const hasTempSource = sources.some((s) => s.isTemporary);
  if (
    hasTempSource &&
    (q.includes("upload") ||
      q.includes("file") ||
      q.includes("document") ||
      q.includes("url") ||
      q.includes("align") ||
      q.includes("conflict"))
  ) {
    return "uploaded_source";
  }

  return "general_synthesis";
}

function rankSourcesByQuery(message: string, sources: RegulatorySource[]): number[] {
  const tokens = message
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored = sources.map((src, idx) => {
    const haystack = `${src.shortCode} ${src.title} ${src.categoryLabel} ${src.summary} ${src.content}`.toLowerCase();
    let score = src.isTemporary ? 3 : 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 2;
      if (src.shortCode.toLowerCase().includes(tok)) score += 4;
    }
    return { idx: idx + 1, score };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.map((s) => s.idx);
}

function buildFollowUps(sources: RegulatorySource[], intent: TopicIntent): string[] {
  const hasFisheries = findSourceIndex(sources, ["ra-8550", "RA 8550"]);
  const hasDao = findSourceIndex(sources, ["denr-dao-2023-08", "DENR DAO 2023-08"]);
  const hasIp = findSourceIndex(sources, ["dpwh-ipp-framework", "IPP"]);
  const hasPencas = findSourceIndex(sources, ["ra-11995", "PENCAS"]);
  const hasEnipas = findSourceIndex(sources, ["ra-11038", "ENIPAS"]);

  const candidates: string[] = [];
  if (intent !== "fisheries_coastal_fpv" && (hasFisheries || hasDao)) {
    candidates.push(
      "How do RA 8550 15-km municipal waters and FARMC consultations apply to coastal or floating solar projects?"
    );
  }
  if (intent !== "ancestral_fpic_community" && hasIp) {
    candidates.push(
      "What Field-Based Investigation (FBI) and Living Consent (FPIC) steps are required before DOE service contract development?"
    );
  }
  if (intent !== "pencas_natural_capital" && hasPencas) {
    candidates.push(
      "How does RA 11995 (PENCAS) natural capital accounting complement upstream spatial siting?"
    );
  }
  if (intent !== "ra9513_vs_enipas" && hasEnipas) {
    candidates.push(
      "What separates Strict Protection Zones from Multiple-Use Zones under RA 11038 (ENIPAS)?"
    );
  }
  if (candidates.length < 2) {
    candidates.push(
      `Compare permit sequence and host-community obligations across my ${sources.length} selected sources.`
    );
  }
  return candidates.slice(0, 3);
}

function buildScreeningSection(
  screening: ScreeningResult | null | undefined,
  sources: RegulatorySource[]
): string {
  if (!screening) return "";
  const enipasIdx = findSourceIndex(sources, ["ra-11038", "ENIPAS"]);
  const fishIdx = findSourceIndex(sources, ["ra-8550", "RA 8550"]);
  const ippIdx = findSourceIndex(sources, ["dpwh-ipp-framework", "IPP"]);

  const findingsLines = screening.findings.length
    ? screening.findings
        .slice(0, 5)
        .map((f) => {
          const badge = f.isSimulated ? "(Sim overlay)" : "(Official baseline)";
          const ref =
            f.layerId.includes("nipas") || f.layerId.includes("wdpa") || f.layerId.includes("kba")
              ? tag(enipasIdx)
              : f.layerId.includes("municipal")
              ? tag(fishIdx)
              : f.layerId.includes("cadt")
              ? tag(ippIdx)
              : "";
          return `- **${f.layerName}** ${badge}: *${f.featureName}* — ${f.overlapHa} ha (${f.overlapPct}%)${ref}`;
        })
        .join("\n")
    : "- No spatial overlaps flagged across currently screened ecological or tenurial layers.";

  return `\n### Attached Horizon Screening Context (${screening.corridorName || "Philippines"})\n- **Geometry & Area:** ${screening.geometryType} (${screening.areaHa} ha) centered at \`[${screening.centroid[0]}, ${screening.centroid[1]}]\`\n- **Indicative Screening Verdict:** **${screening.verdict}**\n${findingsLines}\n`;
}

export function generateSimulatedAuraResponse({
  message,
  sources,
  lens,
  language,
  screening,
}: DemoEngineParams): AuraStructuredResponse {
  const intent = detectTopicIntent(message, sources, screening);
  const langWrap = LANGUAGE_WRAPPER[language];
  const lensInfo = LENS_FRAMING[lens];

  const idx9513 = findSourceIndex(sources, ["ra-9513", "RA 9513"]);
  const idx9136 = findSourceIndex(sources, ["ra-9136", "EPIRA"]);
  const idx11234 = findSourceIndex(sources, ["ra-11234", "EVOSS"]);
  const idx11646 = findSourceIndex(sources, ["ra-11646", "RA 11646"]);
  const idx11038 = findSourceIndex(sources, ["ra-11038", "ENIPAS"]);
  const idx11995 = findSourceIndex(sources, ["ra-11995", "PENCAS"]);
  const idx8550 = findSourceIndex(sources, ["ra-8550", "RA 8550"]);
  const idxDao2023 = findSourceIndex(sources, ["denr-dao-2023-08", "DENR DAO 2023-08"]);
  const idxDao2024 = findSourceIndex(sources, ["denr-dao-2024-05", "DENR DAO 2024-05"]);
  const idxIpp = findSourceIndex(sources, ["dpwh-ipp-framework", "IPP"]);
  const idxLgc = findSourceIndex(sources, ["ra-7160", "LGC"]);
  const idxEr194 = findSourceIndex(sources, ["de-dc-96-08-009", "ER 1-94"]);
  const idxPeiss = findSourceIndex(sources, ["dao-2003-30-rpm", "PEISS"]);
  const idxRei = findSourceIndex(sources, ["rei-call-to-action", "rei-policy-meets-practice", "REI"]);

  const rankedIndices = rankSourcesByQuery(message, sources);
  const top1 = rankedIndices[0] ?? 1;
  const top2 = rankedIndices[1] ?? null;

  let verdictLabel = "Indicative Safeguards Synthesis";
  let verdictTone: AuraVisualSummary["verdictTone"] = "info";
  let localReality = "";
  let practicalNext = lensInfo.nextStep;
  let bodyMarkdown = "";

  if (intent === "ra9513_vs_enipas") {
    verdictLabel = "Conditional — Statutory Zone Check Required";
    verdictTone = "conditional";
    localReality = `RA 9513 promotes renewable energy development through service contracts and fiscal incentives${tag(idx9513)}, while RA 11038 (ENIPAS) strictly limits infrastructure inside 94 legislated protected areas and requires PAMB clearance in Multiple-Use Zones${tag(idx11038)}.`;

    const parts: string[] = [];
    parts.push(
      `### Comparing RA 9513 & RA 11038 (ENIPAS) on RE Siting & Safeguards`
    );
    parts.push(
      `- **Clean Energy Mandate vs. Statutory Exclusions:** **RA 9513** accelerates clean energy commercialization through DOE-awarded RE Service Contracts, RPS, FIT, Net Metering, and tax incentives${tag(idx9513 ?? top1)}. However, RA 9513 incentives do **not** supersede **RA 11038 (ENIPAS)**, which classifies legislated protected areas into **Strict Protection Zones (SPZs — NO-GO)** and regulated **Multiple-Use Zones (MUZs)** overseen by the Protected Area Management Board (PAMB)${tag(idx11038 ?? top2)}.`
    );
    parts.push(
      `- **Siting & Permitting Implications:** Projects intersecting an E-NIPAS **Strict Protection Zone** face a statutory prohibition and must be redesigned or re-sited outside core habitats${tag(idx11038 ?? top1)}. Within an E-NIPAS **Multiple-Use Zone**, RE development is conditional on a **PAMB Resolution / Special Use Agreement in Protected Areas (SAPA)** alongside an Environmental Compliance Certificate (ECC) under the PEISS${tag(idx11038 ?? idxPeiss)}.`
    );
    if (idx11995) {
      parts.push(
        `- **Natural Capital Accounting Alignment:** **RA 11995 (PENCAS)** reinforces early avoidance of high-conservation zones by incorporating ecosystem degradation and natural capital valuation into national planning metrics${tag(idx11995)}.`
      );
    }
    if (idx8550 || idxDao2023) {
      parts.push(
        `- **Aquatic & Coastal Interaction:** For nearshore, offshore, or lake projects, **RA 8550** reserves the 15-km municipal waters for small-scale fisherfolk with mandatory FARMC consultation${tag(idx8550)}, while **DENR DAO 2023-08** governs carrying-capacity limits and bathymetric baselines for Laguna de Bay floating solar${tag(idxDao2023)}.`
      );
    }
    if (idxIpp) {
      parts.push(
        `- **Indigenous Peoples & Ancestral Domains:** Where protected areas overlap ancestral domains (marked *(Sim)* in Horizon until verified with NCIP), Field-Based Investigation (FBI) and **Living Consent (FPIC)** under NCIP AO No. 3 must precede ground disturbance${tag(idxIpp)}.`
      );
    }
    if (!idx9513 || !idx11038) {
      parts.push(
        `- **Selected Source Gap Note:** For full statutory cross-comparison, ensure both **RA 9513** and **RA 11038 / ENIPAS** remain checked in the Sources panel.`
      );
    }
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "screening_context" && screening) {
    verdictLabel =
      screening.verdict === "NO-GO"
        ? "NO-GO — Critical Exclusion Overlap"
        : screening.verdict === "CONDITIONAL / HIGH-RISK"
        ? "Conditional — Multi-Agency Safeguards"
        : "Low-Conflict — Standard Baseline Checks";
    verdictTone =
      screening.verdict === "NO-GO"
        ? "no_go"
        : screening.verdict === "CONDITIONAL / HIGH-RISK"
        ? "conditional"
        : "low_conflict";
    localReality = `Horizon screened a ${screening.areaHa} ha ${screening.geometryType.toLowerCase()} in ${screening.corridorName || "the Philippines"} (${screening.findings.length} overlap${screening.findings.length === 1 ? "" : "s"}), returning an indicative **${screening.verdict}** status.`;

    const parts: string[] = [
      `### Upstream Regulatory Interpretation of Your Horizon Screening`,
      `- **Authoritative Baselines vs. Simulated Overlays:** Authoritative overlaps (such as **WDPA Protected Areas** or **Feb 2026 KBAs**) indicate potential E-NIPAS strict-protection or PAMB boundaries${tag(idx11038 ?? top1)}, whereas overlays marked **(Sim)** (simulated CADT/CALT, 15-km municipal waters, prime agricultural land, or CLUP zoning) highlight likely tenurial or LGU constraints that must be ground-truthed with NCIP, BFAR, or the host MPDO${tag(idxIpp ?? idx8550 ?? top1)}.`,
      `- **Permitting & Safeguards Next Steps:** ${screening.verdict === "NO-GO" ? "Re-boundary or relocate the proposed footprint outside NO-GO protected cores before filing service contract commitments" : "Initiate early scoping with DENR-EMB, PAMB (if applicable), LGU Sanggunian, and host communities"} while tracking statutory agency clocks under EVOSS${tag(idx11234 ?? top1)}.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "fisheries_coastal_fpv") {
    verdictLabel = "Conditional — Fishery & Lake Safeguards";
    verdictTone = "conditional";
    localReality = `RA 8550 protects the 15-km municipal waters and mandates FARMC participation${tag(idx8550 ?? top1)}, while DENR DAO 2023-08 sets spatial allocation and bathymetric rules for floating solar in Laguna de Bay${tag(idxDao2023 ?? top2 ?? top1)}.`;

    const parts: string[] = [
      `### Coastal, Municipal Waters & Floating Solar Safeguards`,
      `- **15-km Municipal Waters Reservation:** Under **RA 8550** (and strengthened enforcement under RA 10654), municipal waters within 15 km of the shoreline fall under primary LGU and **FARMC** stewardship to protect artisanal fisherfolk access and spawning habitats${tag(idx8550 ?? top1)}.`,
      `- **Floating Solar (FPV) Carrying Capacity:** **DENR DAO 2023-08** (and its 2024 amendments) governs Environmental Compliance Certificate (ECC) applications for floating PV in Laguna de Bay through LLDA lake-zoning caps, bathymetric surveys, anchor/cabling safeguards, and navigation lane clearances${tag(idxDao2023 ?? idxDao2024 ?? top1)}.`,
      `- **Ecosystem & Shoreline Protection:** Complement municipal fishery reviews with **ENIPAS** marine sanctuary/mangrove buffer checks${tag(idx11038)} and natural capital accounting under **RA 11995 (PENCAS)**${tag(idx11995)} prior to civil works.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "ancestral_fpic_community") {
    verdictLabel = "Requires Living Consent & Community Equity";
    verdictTone = "conditional";
    localReality = `Ancestral domain overlaps require NCIP AO No. 3 Field-Based Investigation and Living Consent (FPIC)${tag(idxIpp ?? top1)}, alongside host-community benefit-sharing and LGU consultation.`;

    const parts: string[] = [
      `### Indigenous Peoples, Living Consent (FPIC) & Host-Community Safeguards`,
      `- **Living Consent Over Checkbox Compliance:** Under the **NCIP AO No. 3 (s. 2012) / IPP Framework**, projects touching ancestral domains (CADT/CALT) must undergo formal **Field-Based Investigation (FBI)**, transparent community validation, and genuine **Free, Prior, and Informed Consent (FPIC)** respected as ongoing Living Consent${tag(idxIpp ?? top1)}.`,
      `- **Community Shield Data Stewardship:** Exact CADT/CALT boundaries shown in Horizon are **simulated (Sim)** and generalized into a 1 km × 1 km Community Shield grid for Tier 1 and Tier 2 users; official boundary verification must always be requested directly through **NCIP** and Indigenous Cultural Communities.`,
      `- **LGU Consultation & ER 1-94 Host Benefits:** Coordinate Sanggunian prior consultation under **RA 7160**${tag(idxLgc)} and structure mandatory **ER 1-94** remittances (P0.01/kWh) for electrification, development/livelihood, and reforestation funds in host barangays and LGUs${tag(idxEr194 ?? idx9513)}.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "pencas_natural_capital") {
    verdictLabel = "Natural Capital & Ecological Valuation";
    verdictTone = "info";
    localReality = `RA 11995 (PENCAS) integrates ecosystem condition and natural resource depletion into official planning valuation${tag(idx11995 ?? top1)}, reinforcing upstream avoidance of KBAs and protected areas.`;

    const parts: string[] = [
      `### RA 11995 (PENCAS) & Upstream Biodiversity Accounting`,
      `- **Natural Capital Accounting Mandate:** **RA 11995 (PENCAS)** institutionalizes standardized physical and monetary accounting of ecosystems, watersheds, mangroves, and biodiversity assets across PSA, NEDA, and DENR planning cycles${tag(idx11995 ?? top1)}.`,
      `- **Decision-Support Link to Spatial Siting:** Integrating PENCAS asset baselines with **ENIPAS** protected-area boundaries${tag(idx11038)} and **Feb 2026 KBA** datasets makes ecological trade-offs transparent early—supporting **Responsible Energy Initiative (REI PH)** upstream safeguarding principles rather than treating biodiversity solely as late-stage mitigation${tag(idxRei ?? idx9513)}.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "permitting_evoss_grid") {
    verdictLabel = "Structured Multi-Agency Permitting Sequence";
    verdictTone = "info";
    localReality = `EVOSS (RA 11234) enforces unified electronic permitting timeframes${tag(idx11234 ?? top1)}, coordinated with DOE service contracts${tag(idx9513)}, EPIRA market/grid rules${tag(idx9136)}, and microgrid rules${tag(idx11646)}.`;

    const parts: string[] = [
      `### Statutory Permitting Sequence, EVOSS & Grid Governance`,
      `- **Unified Timeframes (RA 11234 / EVOSS):** **EVOSS** establishes legally binding electronic review timelines across energy permitting agencies, though completeness checks still depend on prior environmental and social clearances${tag(idx11234 ?? top1)}.`,
      `- **Market, Grid & Off-Grid Pathways:** **RA 9136 (EPIRA)** governs generation-transmission-distribution unbundling, ERC oversight, and grid interconnection rules${tag(idx9136)}, **RA 9513** governs RE Service Contracts and market mechanisms${tag(idx9513)}, and **RA 11646** enables Competitive Microgrid Service Providers (CMSPs) in unserved/underserved island areas${tag(idx11646)}.`,
      `- **Non-Waivable Upstream Safeguards:** Before expecting EVOSS action clocks to conclude smoothly, projects must clear **ENIPAS / PAMB** zoning${tag(idx11038)}, **PEISS / ECC** reviews${tag(idxPeiss ?? idxDao2023)}, **RA 8550** fishery consultations${tag(idx8550)}, and **NCIP FPIC** where applicable${tag(idxIpp)}.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else if (intent === "uploaded_source") {
    const tempIndices = sources
      .map((s, i) => ({ s, idx: i + 1 }))
      .filter((entry) => entry.s.isTemporary);
    const primaryTemp = tempIndices[0];
    verdictLabel = "Cross-Source Document Synthesis";
    verdictTone = "info";
    localReality = `Compares your checked session document (${primaryTemp?.s.title || "uploaded source"}) against the active statutory frameworks selected in the Sources panel.`;

    const parts: string[] = [
      `### Alignment Check Across Uploaded & Statutory Sources`,
      `- **Session Document Summary:** *${primaryTemp?.s.title}*${tag(primaryTemp?.idx ?? top1)} highlights: ${primaryTemp?.s.summary || sources[0].summary}`,
      `- **Statutory Benchmark Comparison:** Cross-check the document's siting, timeline, or compliance assumptions against active Philippine safeguards—including **RA 9513**${tag(idx9513)}, **ENIPAS** protected-area exclusions${tag(idx11038)}, **RA 8550** municipal water protections${tag(idx8550)}, and **NCIP Living Consent** requirements${tag(idxIpp)}.`,
    ];
    bodyMarkdown = parts.join("\n\n");
  } else {
    // General grounded synthesis matching the user's highest-scoring checked sources
    const primarySrc = sources[top1 - 1] || sources[0];
    const secondarySrc = top2 ? sources[top2 - 1] : null;
    verdictLabel = "Grounded Policy & Safeguards Brief";
    verdictTone = "info";
    localReality = `${langWrap.introPrefix} (${sources.length} active), led by ${primarySrc.shortCode}${secondarySrc ? ` and ${secondarySrc.shortCode}` : ""}.`;

    const bulletLines = rankedIndices.slice(0, Math.min(4, sources.length)).map((idx) => {
      const s = sources[idx - 1];
      return `- **${s.shortCode} — ${s.title}:** ${s.summary} [${idx}]`;
    });

    const parts: string[] = [
      `### Grounded Synthesis Across Your ${sources.length} Selected Source${sources.length === 1 ? "" : "s"}`,
      ...bulletLines,
    ];
    if (
      message.toLowerCase().includes("tax") ||
      message.toLowerCase().includes("bidding") ||
      message.toLowerCase().includes("solar tariff")
    ) {
      parts.push(
        `- **Coverage Note:** For deeper commercial or tariff specifics beyond the selected summaries, check or upload relevant DOE/ERC circulars in the Sources panel.`
      );
    }
    bodyMarkdown = parts.join("\n\n");
  }

  const screeningSection = buildScreeningSection(screening, sources);
  const fullMarkdown = [
    bodyMarkdown,
    screeningSection,
    `### ${langWrap.lensHeading} (${lensInfo.label})\n${lensInfo.guidance}`,
    langWrap.indicativeNote,
  ]
    .filter(Boolean)
    .join("\n\n");

  const { answerMarkdown, citations } = reconcileGroundedCitations(
    [],
    fullMarkdown,
    sources
  );

  // Guarantee at least the primary referenced checked sources appear in citations
  const finalCitations: AuraCitation[] =
    citations.length > 0
      ? citations
      : rankedIndices.slice(0, Math.min(3, sources.length)).map((idx) => {
          const s = sources[idx - 1];
          return {
            index: idx,
            sourceId: s.id,
            sourceTitle: s.title,
            shortCode: s.shortCode,
            excerpt: s.summary,
          };
        });

  const frameworksReferenced = Array.from(
    new Set(finalCitations.map((c) => c.shortCode))
  );

  return {
    visualSummary: {
      verdictLabel,
      verdictTone,
      localEcologicalReality: localReality,
      practicalNextStep: practicalNext,
    },
    multiFrameworkSynthesis: frameworksReferenced.length >= 2 || sources.length >= 2,
    frameworksReferenced,
    answerMarkdown,
    citations: finalCitations,
    followUpQuestions: buildFollowUps(sources, intent),
  };
}
