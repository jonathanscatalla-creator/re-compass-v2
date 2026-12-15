import type { AccessTier } from "@/lib/types";

export function canViewUnmaskedAncestralForTier(tier: AccessTier): boolean {
  return tier === "tier3_regulator" || tier === "admin";
}

export function canExportClupForTier(tier: AccessTier): boolean {
  return tier === "tier2_lgu" || tier === "tier3_regulator" || tier === "admin";
}
