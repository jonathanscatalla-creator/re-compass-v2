"use client";

import React, { useState } from "react";
import { ShieldCheck, AlertTriangle, Lock } from "lucide-react";
import { ReiLogoMark, SpectrumStrip } from "@/components/brand/ReiLogoMark";

interface DisclaimerModalProps {
  onAccept: () => void;
}

export function DisclaimerModal({ onAccept }: DisclaimerModalProps) {
  const [ackSafeguards, setAckSafeguards] = useState(false);
  const [ackGovernance, setAckGovernance] = useState(false);

  const canProceed = ackSafeguards && ackGovernance;

  return (
    <div className="rei-batik-pattern fixed inset-0 z-50 flex items-center justify-center bg-[#192B41]/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <SpectrumStrip className="h-1 w-full" />

        <div className="p-6 md:p-8">
          <div className="mb-5 flex items-center gap-3.5">
            <ReiLogoMark size={44} />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#015193] dark:text-[#87B9CF]">
                Responsible Energy Initiative Philippines
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                RE Compass — Disclaimer &amp; Data Governance
              </h1>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm leading-relaxed text-[var(--text-body)]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E67E22]" />
              <p>
                <strong className="text-[var(--text-primary)]">Upstream Safeguarding Decision Support Only:</strong>{" "}
                RE Compass helps the sector get the groundwork right before capital is committed. It supports early
                participatory screening and regulatory orientation, and does <em>not</em> replace statutory permitting,
                DENR-EMB Environmental Compliance Certificates (ECC), Protected Area Management Board (PAMB) clearances,
                or formal NCIP <strong className="text-[var(--text-primary)]">Living Consent (FPIC)</strong> processes.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#015193] dark:text-[#87B9CF]" />
              <p>
                <strong className="text-[var(--text-primary)]">Community Shield &amp; Commercial Neutrality:</strong>{" "}
                To protect Indigenous Peoples and local customary stewards, ancestral domain coordinates are generalized
                to a 1 km grid on public access tiers. Map faces remain commercially neutral so no single interest owns
                the table.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 p-3.5 text-sm transition hover:border-[#015193]/60 dark:hover:border-[#87B9CF]/60">
              <input
                type="checkbox"
                checked={ackSafeguards}
                onChange={(e) => setAckSafeguards(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#015193]"
              />
              <span className="text-[var(--text-body)]">
                I understand that RE Compass outputs are indicative upstream safeguarding baselines and must be verified
                with affected communities, host LGUs, and statutory agencies.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 p-3.5 text-sm transition hover:border-[#015193]/60 dark:hover:border-[#87B9CF]/60">
              <input
                type="checkbox"
                checked={ackGovernance}
                onChange={(e) => setAckGovernance(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#015193]"
              />
              <span className="text-[var(--text-body)]">
                I agree to respect RE Compass data governance rules, including Community Shield masking and
                rights-respecting engagement standards.
              </span>
            </label>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Build it right, and it stays built · OpenStreetMap &amp; Grounded Aura
            </span>
            <button
              type="button"
              disabled={!canProceed}
              onClick={onAccept}
              className="inline-flex items-center gap-2 rounded-xl bg-[#015193] px-5 py-2.5 text-sm font-semibold text-[#FDF8F0] transition hover:bg-[#013F75] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#004FFF] dark:hover:bg-[#0040D4]"
            >
              <ShieldCheck className="h-4 w-4" />
              Accept &amp; Continue to Access Gate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
