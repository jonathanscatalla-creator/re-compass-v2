"use client";

import React from "react";
import { useAppState } from "@/context/AppStateContext";
import { DisclaimerModal } from "@/components/auth/DisclaimerModal";
import { SimulatedLoginModal } from "@/components/auth/SimulatedLoginModal";
import { GlobalHeader } from "@/components/layout/GlobalHeader";
import { GatewayView } from "@/components/layout/GatewayView";
import { HorizonWorkspace } from "@/components/horizon/HorizonWorkspace";
import { NotebookWorkspace } from "@/components/notebook/NotebookWorkspace";
import { AdminDatabaseWorkspace } from "@/components/admin/AdminDatabaseWorkspace";

export default function HomePage() {
  const { disclaimerAccepted, acceptDisclaimer, user, loginAs, mode } = useAppState();

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {!disclaimerAccepted && <DisclaimerModal onAccept={acceptDisclaimer} />}
      {disclaimerAccepted && !user && <SimulatedLoginModal onLogin={loginAs} />}

      {disclaimerAccepted && user && (
        <>
          <GlobalHeader />
          {mode === "gateway" && <GatewayView />}
          {mode === "horizon" && <HorizonWorkspace />}
          {mode === "notebook" && <NotebookWorkspace />}
          {mode === "admin" && (user.isAdmin ? <AdminDatabaseWorkspace /> : <GatewayView />)}
        </>
      )}
    </div>
  );
}
