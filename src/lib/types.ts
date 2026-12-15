import type { Feature, FeatureCollection, Geometry, Point, Polygon } from "geojson";

export type WorkspaceMode = "gateway" | "horizon" | "notebook" | "admin";

export type AccessTier = "tier1_public" | "tier2_lgu" | "tier3_regulator" | "admin";

export type StakeholderLens =
  | "general"
  | "community_ip"
  | "lgu"
  | "regulator"
  | "ecologist"
  | "developer";

export type SupportedLanguage = "en" | "tl" | "ceb" | "ilo" | "hil";

export type LayerCategoryId =
  | "technical"
  | "ecological"
  | "tenurial"
  | "jurisdictions";

export type SensitivityLevel = "no_go" | "conditional" | "informational";

export type ScreeningVerdict = "NO-GO" | "CONDITIONAL / HIGH-RISK" | "LOW-CONFLICT";

export type DataProvenance = "official" | "simulated";

export type StudioOutputType = "summary" | "infographic" | "table" | "graphic";

export interface AccessUser {
  tier: AccessTier;
  label: string;
  organization: string;
  email: string;
  canViewUnmaskedAncestral: boolean;
  canExportClupScreening: boolean;
  isAdmin?: boolean;
}

export interface LayerDefinition {
  id: string;
  name: string;
  category: LayerCategoryId;
  description: string;
  file: string;
  geometryType: "polygon" | "line" | "point";
  color: string;
  fillOpacity: number;
  sensitivity: SensitivityLevel;
  communityShield?: boolean;
  anonymizedProjectLayer?: boolean;
  powerPlantLayer?: boolean;
  geoFilterable?: boolean;
  mergedIntoLayerId?: string;
  hiddenInLayerDrawer?: boolean;
  simulated?: boolean;
  sourceAttribution: string;
}

export interface LayerCategory {
  id: LayerCategoryId;
  label: string;
  description: string;
  layers: LayerDefinition[];
}

export interface LayerManifest {
  version: string;
  updatedAt: string;
  corridors: PilotCorridor[];
  categories: LayerCategory[];
}

export interface PilotCorridor {
  id: "laguna_de_bay" | "guimaras" | "san_miguel_bay" | "siargao";
  name: string;
  region: string;
  reFocus: string;
  center: [number, number];
  zoom: number;
  summary: string;
  projectCodes: string[];
}

export interface LayerRuntimeState {
  visible: boolean;
  opacity: number;
}

export interface OverlapFinding {
  layerId: string;
  layerName: string;
  category: LayerCategoryId;
  sensitivity: SensitivityLevel;
  featureName: string;
  overlapHa: number;
  overlapPct: number;
  safeguardGuidance: string;
  maskedByCommunityShield: boolean;
  provenance: DataProvenance;
  isSimulated: boolean;
  sourceAttribution?: string;
}

export interface ScreeningResult {
  id: string;
  createdAt: string;
  geometryType: "Polygon" | "Point";
  geometry: Polygon | Point;
  areaHa: number;
  centroid: [number, number];
  verdict: ScreeningVerdict;
  summaryHeadline: string;
  findings: OverlapFinding[];
  corridorName?: string;
  provenanceDisclaimer?: string;
}

export type SourceCategoryId =
  | "statutory"
  | "doe"
  | "eia_emb"
  | "protected_areas"
  | "ip_fpic"
  | "lgu_clup"
  | "power_sector"
  | "offshore_roadmaps"
  | "rei_civil_society"
  | "jurisprudence"
  | "project_dossier"
  | "uploaded_session"
  | "external_url";

export interface RegulatorySource {
  id: string;
  title: string;
  shortCode: string;
  category: SourceCategoryId;
  categoryLabel: string;
  jurisdiction: string;
  year: string;
  summary: string;
  sourceUrl?: string;
  corridorId?: string;
  coordinates?: [number, number];
  content: string;
  isTemporary?: boolean;
}

export interface AuraVisualSummary {
  verdictLabel: string;
  verdictTone: "no_go" | "conditional" | "low_conflict" | "info";
  localEcologicalReality: string;
  practicalNextStep: string;
}

export interface AuraCitation {
  index: number;
  sourceId: string;
  sourceTitle: string;
  shortCode: string;
  excerpt: string;
}

export interface AuraStructuredResponse {
  visualSummary: AuraVisualSummary;
  multiFrameworkSynthesis: boolean;
  frameworksReferenced: string[];
  answerMarkdown: string;
  citations: AuraCitation[];
  followUpQuestions?: string[];
}

export type AuraExecutionMode = "auto" | "live" | "demo";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  timestamp: string;
  text: string;
  structured?: AuraStructuredResponse;
  error?: string;
  attachedScreening?: ScreeningResult | null;
  groundedSourceCodes?: string[];
  groundedSourceCount?: number;
  responseMode?: "live" | "demo";
}

export type StudioDetailLevel = "concise" | "standard" | "detailed";

export interface StudioCustomizationOptions {
  focusTopic?: string;
  language?: SupportedLanguage;
  detailLevel?: StudioDetailLevel;
  // Summary / Report options
  reportFormat?:
    | "briefing_doc"
    | "executive_summary"
    | "community_lgu_brief"
    | "study_guide"
    | "permitting_audit";
  structureStyle?: "sections_bullets" | "narrative_brief" | "action_checklist";
  // Infographic options
  infographicLayout?: "bento_cards" | "landscape_overview" | "portrait_summary";
  infographicTheme?: "ecological_teal" | "editorial_slate" | "field_amber";
  infographicFocus?: "thresholds_metrics" | "safeguards_comparison" | "permitting_timeline";
  // Table options
  tablePreset?:
    | "compliance_matrix"
    | "permit_checklist"
    | "threshold_comparison"
    | "stakeholder_roles";
  includeCitationColumn?: boolean;
  customColumns?: string;
  // Graphic (SVG) options
  diagramType?: "permitting_flowchart" | "governance_map" | "spatial_cross_section" | "decision_tree";
  diagramComplexity?: "overview" | "detailed";
  diagramPalette?: "ecological_teal" | "slate_monochrome" | "high_contrast";
}

export interface StudioArtifact {
  id: string;
  type: StudioOutputType;
  title: string;
  createdAt: string;
  sourceCount: number;
  customizationSummary?: string;
  customization?: StudioCustomizationOptions;
  // For summary
  summarySections?: { heading: string; bullets: string[] }[];
  keyTakeaway?: string;
  // For infographic
  infographicStats?: { label: string; value: string; note: string }[];
  infographicPillars?: { title: string; detail: string; status: "safeguard" | "caution" | "action" }[];
  // For table
  tableHeaders?: string[];
  tableRows?: string[][];
  // For graphic
  svgCode?: string;
  graphicCaption?: string;
}

export type LoadedGeoJsonMap = Record<string, FeatureCollection<Geometry>>;
export type DrawnFeature = Feature<Polygon | Point>;
