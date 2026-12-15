import crypto from "node:crypto";
import { eq, lt } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { ensureDatabaseSchema, getDb, type CompassDb } from "@/db";
import { adminCredentials, adminSessions } from "@/db/schema";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MIN_PASSCODE_LENGTH = 8;
const DEFAULT_ALLOWED_ADMIN_EMAIL = "j.catalla@forumforthefuture.org";

export type AdminAuthMode = "env" | "claimed" | "unclaimed";

export interface AdminAuthStatus {
  mode: AdminAuthMode;
  configured: boolean;
}

export interface AdminSessionResult {
  token: string;
  email: string;
  expiresAt: string;
}

export function getAllowedAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || DEFAULT_ALLOWED_ADMIN_EMAIL).trim().toLowerCase();
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || "").trim();
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, saltHex, 64).toString("hex");
}

function verifyScryptHash(passcode: string, saltHex: string, storedHashHex: string): boolean {
  const derived = crypto.scryptSync(passcode, saltHex, 64);
  const stored = Buffer.from(storedHashHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export async function getAdminAuthStatus(dbArg?: CompassDb): Promise<AdminAuthStatus> {
  if (getEnvPasscode().length > 0) {
    return { mode: "env", configured: true };
  }
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  const rows = await db
    .select({ id: adminCredentials.id })
    .from(adminCredentials)
    .where(eq(adminCredentials.id, "primary"))
    .limit(1);

  if (rows.length > 0) {
    return { mode: "claimed", configured: true };
  }
  return { mode: "unclaimed", configured: false };
}

async function createAdminSession(email: string, db: CompassDb): Promise<AdminSessionResult> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(token);

  // Opportunistic cleanup of expired sessions
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now.toISOString()));

  await db.insert(adminSessions).values({
    tokenHash,
    email,
    expiresAt,
    createdAt: now.toISOString(),
  });

  return { token, email, expiresAt };
}

/**
 * One-time first-run admin setup/claim when ADMIN_PASSCODE env var is unset
 * and no admin credential has been claimed yet. Restricted strictly to the
 * authorized administrator email and atomically locks after first claim.
 */
export async function claimFirstRunAdmin(
  email: string,
  passcode: string,
  dbArg?: CompassDb
): Promise<AdminSessionResult> {
  if (getEnvPasscode().length > 0) {
    throw new Error("Admin passcode is already managed by server environment configuration.");
  }

  const trimmedEmail = (email || "").trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes("@") || trimmedEmail.length > 160) {
    throw new Error("Please enter a valid administrator email.");
  }
  if (!constantTimeCompareStrings(trimmedEmail, getAllowedAdminEmail())) {
    throw new Error("UNAUTHORIZED_ADMIN_EMAIL");
  }
  if (!passcode || passcode.length < MIN_PASSCODE_LENGTH) {
    throw new Error(`Admin passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`);
  }
  if (passcode.length > 128) {
    throw new Error("Admin passcode is too long.");
  }

  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPasscode(passcode, salt);
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: adminCredentials.id })
      .from(adminCredentials)
      .where(eq(adminCredentials.id, "primary"))
      .limit(1);

    if (existing.length > 0) {
      throw new Error("ALREADY_CLAIMED");
    }

    await tx.insert(adminCredentials).values({
      id: "primary",
      email: trimmedEmail,
      passwordHash,
      salt,
      createdAt: now,
      updatedAt: now,
    });
  });

  return createAdminSession(trimmedEmail, db);
}

/**
 * Verifies BOTH the authorized administrator email and passcode against server-side
 * ADMIN_PASSCODE (priority) or the claimed scrypt hash in SQLite, then issues a
 * server-verified Bearer token.
 */
export async function authenticateAdmin(
  email: string,
  passcode: string,
  dbArg?: CompassDb
): Promise<AdminSessionResult> {
  if (!email || typeof email !== "string" || !email.trim()) {
    throw new Error("Admin email is required.");
  }
  if (!passcode || typeof passcode !== "string") {
    throw new Error("Passcode is required.");
  }

  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const normalizedEmail = email.trim().toLowerCase();
  const allowedEmail = getAllowedAdminEmail();
  const emailAuthorized = constantTimeCompareStrings(normalizedEmail, allowedEmail);

  const envPasscode = getEnvPasscode();
  if (envPasscode.length > 0) {
    const passValid = constantTimeCompareStrings(passcode, envPasscode);
    if (!emailAuthorized || !passValid) {
      throw new Error("Invalid admin credentials.");
    }
    return createAdminSession(allowedEmail, db);
  }

  const rows = await db
    .select()
    .from(adminCredentials)
    .where(eq(adminCredentials.id, "primary"))
    .limit(1);

  if (rows.length === 0) {
    throw new Error("Admin access has not been claimed yet. Complete first-run setup.");
  }

  const cred = rows[0];
  const credEmailMatches = constantTimeCompareStrings(
    normalizedEmail,
    cred.email.trim().toLowerCase()
  );
  const passValid = verifyScryptHash(passcode, cred.salt, cred.passwordHash);

  if (!emailAuthorized || !credEmailMatches || !passValid) {
    throw new Error("Invalid admin credentials.");
  }

  return createAdminSession(allowedEmail, db);
}

export async function verifyAdminToken(
  token: string | null | undefined,
  dbArg?: CompassDb
): Promise<{ email: string } | null> {
  if (!token || typeof token !== "string" || token.length < 32) return null;

  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const tokenHash = sha256Hex(token);
  const rows = await db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.tokenHash, tokenHash))
    .limit(1);

  const session = rows[0];
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
    return null;
  }

  // Enforce current email allowlist even for existing tokens
  if (!constantTimeCompareStrings(session.email.trim().toLowerCase(), getAllowedAdminEmail())) {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
    return null;
  }

  return { email: session.email };
}

export async function revokeAdminToken(
  token: string | null | undefined,
  dbArg?: CompassDb
): Promise<void> {
  if (!token || typeof token !== "string") return;
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  const tokenHash = sha256Hex(token);
  await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization") || req.headers.get("Authorization");
  if (!header) return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  return match ? match[1] : null;
}

export async function requireAdminAuth(
  req: NextRequest,
  dbArg?: CompassDb
): Promise<{ email: string } | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  return verifyAdminToken(token, dbArg);
}
