"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { INITIAL_SOURCES } from "@/data/sources/manifest";
import { EMPTY_GEO_FILTER, type GeoFilterState, type ProjectStatusBucket, type TechnologyBucket } from "@/lib/spatial/geoFilter";
import type {
  AccessTier,
  AccessUser,
  AuraExecutionMode,
  ChatMessage,
  LayerRuntimeState,
  RegulatorySource,
  ScreeningResult,
  StakeholderLens,
  StudioArtifact,
  SupportedLanguage,
  WorkspaceMode,
} from "@/lib/types";

export interface LoginTokensArg {
  adminToken?: string | null;
  tierToken?: string | null;
}

interface AppStateContextValue {
  disclaimerAccepted: boolean;
  acceptDisclaimer: () => void;
  user: AccessUser | null;
  adminToken: string | null;
  tierToken: string | null;
  getAuthHeaders: () => Record<string, string>;
  loginAs: (user: AccessUser, tokenArg?: string | LoginTokensArg | null) => void;
  switchRegularTier: (tier: Exclude<AccessTier, "admin">) => Promise<void>;
  logout: () => void;
  mode: WorkspaceMode;
  setMode: (mode: WorkspaceMode) => void;
  lens: StakeholderLens;
  setLens: (lens: StakeholderLens) => void;
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  sources: RegulatorySource[];
  addSource: (source: RegulatorySource, autoSelect?: boolean) => void;
  removeSource: (id: string) => void;
  selectedSourceIds: string[];
  toggleSourceSelection: (id: string) => void;
  selectSourceOnly: (ids: string[]) => void;
  activeScreening: ScreeningResult | null;
  setActiveScreening: (result: ScreeningResult | null) => void;
  openDossierInNotebook: (dossierId: string) => void;
  sendScreeningToNotebook: (result: ScreeningResult) => void;
  dataVersion: number;
  bumpDataVersion: () => void;
  // Cross-workspace persisted UI state (survives Horizon <-> Notebook <-> Database switching)
  chatMessages: ChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  studioArtifacts: StudioArtifact[];
  setStudioArtifacts: React.Dispatch<React.SetStateAction<StudioArtifact[]>>;
  activeStudioArtifactId: string | null;
  setActiveStudioArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
  horizonGeoFilter: GeoFilterState;
  setHorizonGeoFilter: React.Dispatch<React.SetStateAction<GeoFilterState>>;
  horizonSelectedStatuses: ProjectStatusBucket[];
  setHorizonSelectedStatuses: React.Dispatch<React.SetStateAction<ProjectStatusBucket[]>>;
  horizonSelectedTechnologies: TechnologyBucket[];
  setHorizonSelectedTechnologies: React.Dispatch<React.SetStateAction<TechnologyBucket[]>>;
  horizonLayerStates: Record<string, LayerRuntimeState>;
  setHorizonLayerStates: React.Dispatch<React.SetStateAction<Record<string, LayerRuntimeState>>>;
  auraMode: AuraExecutionMode;
  setAuraMode: React.Dispatch<React.SetStateAction<AuraExecutionMode>>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

const DEFAULT_SELECTED_IDS = [
  "ra-9513",
  "ra-11038",
  "ra-8550",
  "ra-11995",
  "denr-dao-2023-08",
  "dpwh-ipp-framework",
];

const REGULAR_TIER_PROFILES: Record<Exclude<AccessTier, "admin">, AccessUser> = {
  tier1_public: {
    tier: "tier1_public",
    label: "Tier 1 — Public & Community",
    organization: "Public Commons / Civil Society",
    email: "community@rei-ph.org",
    canViewUnmaskedAncestral: false,
    canExportClupScreening: false,
    isAdmin: false,
  },
  tier2_lgu: {
    tier: "tier2_lgu",
    label: "Tier 2 — LGU / Local Planner",
    organization: "Municipal Planning & Development Office (MPDO)",
    email: "planner@lgu.gov.ph",
    canViewUnmaskedAncestral: false,
    canExportClupScreening: true,
    isAdmin: false,
  },
  tier3_regulator: {
    tier: "tier3_regulator",
    label: "Tier 3 — National Regulator",
    organization: "DENR / DOE / NCIP Safeguards Desk",
    email: "safeguards@regulator.gov.ph",
    canViewUnmaskedAncestral: true,
    canExportClupScreening: true,
    isAdmin: false,
  },
};

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [user, setUser] = useState<AccessUser | null>(null);
  // Session tokens are held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [tierToken, setTierToken] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>("gateway");
  const [lens, setLens] = useState<StakeholderLens>("general");
  const [language, setLanguage] = useState<SupportedLanguage>("en");
  const [sources, setSources] = useState<RegulatorySource[]>(INITIAL_SOURCES);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(DEFAULT_SELECTED_IDS);
  const [activeScreening, setActiveScreening] = useState<ScreeningResult | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  // Cross-workspace preserved state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [studioArtifacts, setStudioArtifacts] = useState<StudioArtifact[]>([]);
  const [activeStudioArtifactId, setActiveStudioArtifactId] = useState<string | null>(null);
  const [horizonGeoFilter, setHorizonGeoFilter] = useState<GeoFilterState>(EMPTY_GEO_FILTER);
  const [horizonSelectedStatuses, setHorizonSelectedStatuses] = useState<ProjectStatusBucket[]>([]);
  const [horizonSelectedTechnologies, setHorizonSelectedTechnologies] = useState<TechnologyBucket[]>([]);
  const [horizonLayerStates, setHorizonLayerStates] = useState<Record<string, LayerRuntimeState>>({});
  const [auraMode, setAuraMode] = useState<AuraExecutionMode>("auto");

  const acceptDisclaimer = () => setDisclaimerAccepted(true);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (adminToken) {
      headers["Authorization"] = `Bearer ${adminToken}`;
    } else if (tierToken) {
      headers["X-Compass-Tier-Token"] = tierToken;
    }
    return headers;
  }, [adminToken, tierToken]);

  const loginAs = useCallback(
    (u: AccessUser, tokenArg?: string | LoginTokensArg | null) => {
      setUser(u);
      if (typeof tokenArg === "string") {
        setAdminToken(u.isAdmin ? tokenArg : null);
        setTierToken(null);
      } else if (tokenArg && typeof tokenArg === "object") {
        setAdminToken(u.isAdmin ? tokenArg.adminToken ?? null : null);
        setTierToken(!u.isAdmin ? tokenArg.tierToken ?? null : null);
      } else {
        setAdminToken(null);
        setTierToken(null);
      }
    },
    []
  );

  const switchRegularTier = useCallback(
    async (nextTier: Exclude<AccessTier, "admin">) => {
      const profile = REGULAR_TIER_PROFILES[nextTier];
      if (!profile) return;
      try {
        const res = await fetch("/api/auth/tier-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tier: nextTier, email: profile.email }),
        });
        const data = (await res.json()) as { token?: string };
        loginAs(profile, { tierToken: res.ok && data.token ? data.token : null });
      } catch {
        loginAs(profile, null);
      }
    },
    [loginAs]
  );

  const logout = useCallback(() => {
    const tokenToRevoke = adminToken;
    setAdminToken(null);
    setTierToken(null);
    setUser(null);
    setMode("gateway");
    if (tokenToRevoke) {
      fetch("/api/admin/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
      }).catch(() => {
        // Best-effort server session revocation
      });
    }
  }, [adminToken]);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const toggleSourceSelection = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectSourceOnly = (ids: string[]) => {
    setSelectedSourceIds(ids);
  };

  const addSource = (source: RegulatorySource, autoSelect = true) => {
    setSources((prev) => [source, ...prev]);
    if (autoSelect) {
      setSelectedSourceIds((prev) => (prev.includes(source.id) ? prev : [source.id, ...prev]));
    }
  };

  const removeSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
    setSelectedSourceIds((prev) => prev.filter((x) => x !== id));
  };

  const openDossierInNotebook = (dossierId: string) => {
    setSelectedSourceIds((prev) => (prev.includes(dossierId) ? prev : [dossierId, ...prev]));
    setMode("notebook");
  };

  const sendScreeningToNotebook = (result: ScreeningResult) => {
    setActiveScreening(result);
    setMode("notebook");
  };

  return (
    <AppStateContext.Provider
      value={{
        disclaimerAccepted,
        acceptDisclaimer,
        user,
        adminToken,
        tierToken,
        getAuthHeaders,
        loginAs,
        switchRegularTier,
        logout,
        mode,
        setMode,
        lens,
        setLens,
        language,
        setLanguage,
        sources,
        addSource,
        removeSource,
        selectedSourceIds,
        toggleSourceSelection,
        selectSourceOnly,
        activeScreening,
        setActiveScreening,
        openDossierInNotebook,
        sendScreeningToNotebook,
        dataVersion,
        bumpDataVersion,
        chatMessages,
        setChatMessages,
        studioArtifacts,
        setStudioArtifacts,
        activeStudioArtifactId,
        setActiveStudioArtifactId,
        horizonGeoFilter,
        setHorizonGeoFilter,
        horizonSelectedStatuses,
        setHorizonSelectedStatuses,
        horizonSelectedTechnologies,
        setHorizonSelectedTechnologies,
        horizonLayerStates,
        setHorizonLayerStates,
        auraMode,
        setAuraMode,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used inside AppStateProvider");
  return ctx;
}
