"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { INITIAL_SOURCES } from "@/data/sources/manifest";
import type {
  AccessUser,
  RegulatorySource,
  ScreeningResult,
  StakeholderLens,
  SupportedLanguage,
  WorkspaceMode,
} from "@/lib/types";

interface AppStateContextValue {
  disclaimerAccepted: boolean;
  acceptDisclaimer: () => void;
  user: AccessUser | null;
  adminToken: string | null;
  loginAs: (user: AccessUser, token?: string | null) => void;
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

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [user, setUser] = useState<AccessUser | null>(null);
  // Admin Bearer token is held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>("gateway");
  const [lens, setLens] = useState<StakeholderLens>("general");
  const [language, setLanguage] = useState<SupportedLanguage>("en");
  const [sources, setSources] = useState<RegulatorySource[]>(INITIAL_SOURCES);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(DEFAULT_SELECTED_IDS);
  const [activeScreening, setActiveScreening] = useState<ScreeningResult | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const acceptDisclaimer = () => setDisclaimerAccepted(true);

  const loginAs = useCallback((u: AccessUser, token?: string | null) => {
    setUser(u);
    if (token !== undefined) {
      setAdminToken(u.isAdmin ? token : null);
    } else if (!u.isAdmin) {
      setAdminToken(null);
    }
  }, []);

  const logout = useCallback(() => {
    const tokenToRevoke = adminToken;
    setAdminToken(null);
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
        loginAs,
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
