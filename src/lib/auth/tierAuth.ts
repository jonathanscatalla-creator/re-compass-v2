import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type { CompassDb } from "@/db";
import { extractBearerToken, requireAdminAuth } from "@/lib/auth/adminAuth";
import {
  canExportClupForTier,
  canViewUnmaskedAncestralForTier,
} from "@/lib/auth/tierCapabilities";
import type { AccessTier } from "@/lib/types";

export { canExportClupForTier, canViewUnmaskedAncestralForTier };

export type RegularAccessTier = Exclude<AccessTier, "admin">;

const TIER_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const VALID_REGULAR_TIERS = new Set<RegularAccessTier>([
  "tier1_public",
  "tier2_lgu",
  "tier3_regulator",
]);

const globalForSecret = globalThis as typeof globalThis & {
  __reCompassTierSecret?: string;
};

function getTierSigningSecret(): string {
  const envSecret = (
    process.env.SESSION_SECRET ||
    process.env.TIER_SESSION_SECRET ||
    process.env.ADMIN_PASSCODE ||
    ""
  ).trim();
  if (envSecret.length >= 16) {
    return crypto.createHash("sha256").update(`tier-v1:${envSecret}`).digest("hex");
  }
  if (!globalForSecret.__reCompassTierSecret) {
    globalForSecret.__reCompassTierSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalForSecret.__reCompassTierSecret;
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getTierSigningSecret())
    .update(encodedPayload, "utf8")
    .digest("base64url");
}

export interface TierTokenPayload {
  tier: RegularAccessTier;
  email: string;
  iat: number;
  exp: number;
}

export function isValidRegularTier(value: unknown): value is RegularAccessTier {
  return typeof value === "string" && VALID_REGULAR_TIERS.has(value as RegularAccessTier);
}

export function issueTierSessionToken(
  tier: RegularAccessTier,
  email = ""
): { token: string; tier: RegularAccessTier; expiresAt: string } {
  if (!isValidRegularTier(tier)) {
    throw new Error("Invalid access tier.");
  }
  const now = Date.now();
  const exp = now + TIER_SESSION_TTL_MS;
  const payload: TierTokenPayload = {
    tier,
    email: email.trim().slice(0, 160),
    iat: now,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return {
    token: `tier.${encoded}.${sig}`,
    tier,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyTierSessionToken(
  token: string | null | undefined
): { tier: RegularAccessTier; email: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "tier") return null;

  const [, encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<TierTokenPayload>;
    if (!isValidRegularTier(parsed.tier)) return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return null;
    return {
      tier: parsed.tier,
      email: typeof parsed.email === "string" ? parsed.email : "",
    };
  } catch {
    return null;
  }
}

export function extractTierToken(req: NextRequest): string | null {
  const tierHeader =
    req.headers.get("x-compass-tier-token") || req.headers.get("X-Compass-Tier-Token");
  if (tierHeader && tierHeader.trim()) {
    return tierHeader.trim();
  }
  const bearer = extractBearerToken(req);
  if (bearer && bearer.startsWith("tier.")) {
    return bearer;
  }
  return null;
}

/**
 * Resolves the authoritative access tier on the server.
 * 1. Verifies Admin Bearer token against SQLite admin_sessions -> "admin".
 * 2. Otherwise verifies HMAC-signed Tier session token -> "tier1_public" | "tier2_lgu" | "tier3_regulator".
 * 3. Fails closed to "tier1_public" if missing, invalid, forged, or expired.
 */
export async function resolveRequestTier(
  req: NextRequest,
  dbArg?: CompassDb
): Promise<AccessTier> {
  const bearer = extractBearerToken(req);
  if (bearer && !bearer.startsWith("tier.")) {
    const admin = await requireAdminAuth(req, dbArg);
    if (admin) return "admin";
  }

  const tierToken = extractTierToken(req);
  const verifiedTier = verifyTierSessionToken(tierToken);
  if (verifiedTier) {
    return verifiedTier.tier;
  }

  return "tier1_public";
}
