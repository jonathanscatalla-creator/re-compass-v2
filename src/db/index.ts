import fs from "fs";
import os from "os";
import path from "path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "@/db/schema";

const DEFAULT_DB_DIR = path.resolve(process.cwd(), "data");
const DEFAULT_DB_FILE = path.join(DEFAULT_DB_DIR, "re-compass.db");

export type CompassDb = LibSQLDatabase<typeof schema>;

let cachedClient: Client | null = null;
let cachedDb: CompassDb | null = null;
let schemaInitialized = false;
let storageNoticeLogged = false;

export interface ResolvedDbLocation {
  url: string;
  mode: "env" | "local" | "tmpdir";
  isEphemeral: boolean;
}

export function resolveDbLocation(): ResolvedDbLocation {
  if (process.env.DATABASE_URL?.trim()) {
    return {
      url: process.env.DATABASE_URL.trim(),
      mode: "env",
      isEphemeral: false,
    };
  }
  try {
    fs.mkdirSync(DEFAULT_DB_DIR, { recursive: true });
    fs.accessSync(DEFAULT_DB_DIR, fs.constants.W_OK);
    const normalized = DEFAULT_DB_FILE.replace(/\\/g, "/");
    return {
      url: `file:${normalized}`,
      mode: "local",
      isEphemeral: false,
    };
  } catch {
    const tmpDir = path.join(os.tmpdir(), "re-compass-data");
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmpFile = path.join(tmpDir, "re-compass.db").replace(/\\/g, "/");
    return {
      url: `file:${tmpFile}`,
      mode: "tmpdir",
      isEphemeral: true,
    };
  }
}

function logStorageModeOnce(loc: ResolvedDbLocation): void {
  if (storageNoticeLogged) return;
  storageNoticeLogged = true;

  if (loc.mode === "tmpdir") {
    console.warn(
      "[RE Compass DB WARNING] Persistent directory ./data is not writable and DATABASE_URL is unset. Falling back to ephemeral os.tmpdir() storage (%s). Admin credentials, active sessions, power plant revisions, spatial mutations, and feature reports MAY NOT PERSIST across server restarts or container resets. Set DATABASE_URL or mount a writable ./data volume for production.",
      loc.url
    );
  } else if (loc.mode === "local") {
    console.info("[RE Compass DB] Using local SQLite database at %s", loc.url);
  } else {
    console.info("[RE Compass DB] Using configured DATABASE_URL storage.");
  }
}

export function getLibsqlClient(): Client {
  if (!cachedClient) {
    const loc = resolveDbLocation();
    logStorageModeOnce(loc);
    cachedClient = createClient({ url: loc.url });
  }
  return cachedClient;
}

export function getDb(): CompassDb {
  if (!cachedDb) {
    cachedDb = drizzle(getLibsqlClient(), { schema });
  }
  return cachedDb;
}

/**
 * Ensures relational tables, indexes, and additive columns exist (idempotent DDL for local SQLite).
 */
export async function ensureDatabaseSchema(client: Client = getLibsqlClient()): Promise<void> {
  if (schemaInitialized && client === cachedClient) return;

  await client.executeMultiple(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS power_plants (
      id TEXT PRIMARY KEY,
      plant_code TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      technology_type TEXT NOT NULL,
      technology_subtype TEXT NOT NULL DEFAULT '',
      capacity_mw REAL NOT NULL DEFAULT 0,
      dependable_mw REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Operational',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      island_group TEXT NOT NULL DEFAULT 'Luzon',
      region TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      municipality TEXT NOT NULL DEFAULT '',
      barangay TEXT NOT NULL DEFAULT '',
      operating_spv TEXT NOT NULL DEFAULT '',
      parent_developer TEXT NOT NULL DEFAULT '',
      engine_model TEXT NOT NULL DEFAULT '',
      operating_hours TEXT NOT NULL DEFAULT '',
      cod TEXT NOT NULL DEFAULT '',
      permitting TEXT NOT NULL DEFAULT '',
      market_type TEXT NOT NULL DEFAULT '',
      source_dataset TEXT NOT NULL DEFAULT '',
      source_sheet TEXT NOT NULL DEFAULT '',
      coordinate_source TEXT NOT NULL DEFAULT '',
      current_version INTEGER NOT NULL DEFAULT 1,
      latest_hash TEXT NOT NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_power_plants_region_prov ON power_plants(region, province);
    CREATE INDEX IF NOT EXISTS idx_power_plants_tech_status ON power_plants(technology_type, status);

    CREATE TABLE IF NOT EXISTS power_plant_revisions (
      revision_id TEXT PRIMARY KEY,
      plant_id TEXT NOT NULL REFERENCES power_plants(id) ON DELETE RESTRICT,
      version_number INTEGER NOT NULL,
      changed_by TEXT NOT NULL,
      change_reason TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      metadata_snapshot TEXT NOT NULL,
      previous_hash TEXT NOT NULL,
      current_hash TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_plant_version ON power_plant_revisions(plant_id, version_number);
    CREATE INDEX IF NOT EXISTS idx_revisions_plant ON power_plant_revisions(plant_id);

    CREATE TABLE IF NOT EXISTS spatial_feature_mutations (
      id TEXT PRIMARY KEY,
      layer_id TEXT NOT NULL,
      feature_key TEXT NOT NULL,
      action TEXT NOT NULL,
      properties_json TEXT,
      geometry_json TEXT,
      changed_by TEXT NOT NULL,
      change_reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_layer_feature_key ON spatial_feature_mutations(layer_id, feature_key);
    CREATE INDEX IF NOT EXISTS idx_spatial_mutations_layer ON spatial_feature_mutations(layer_id);

    CREATE TABLE IF NOT EXISTS spatial_feature_audit_log (
      id TEXT PRIMARY KEY,
      layer_id TEXT NOT NULL,
      feature_key TEXT NOT NULL,
      feature_name TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      change_reason TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_spatial_audit_layer ON spatial_feature_audit_log(layer_id);
    CREATE INDEX IF NOT EXISTS idx_spatial_audit_time ON spatial_feature_audit_log(timestamp);

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS feature_reports (
      id TEXT PRIMARY KEY,
      ticket_number TEXT NOT NULL,
      layer_id TEXT NOT NULL DEFAULT '',
      layer_name TEXT NOT NULL DEFAULT '',
      feature_key TEXT NOT NULL DEFAULT '',
      feature_title TEXT NOT NULL,
      feature_kind TEXT NOT NULL DEFAULT '',
      coordinates_json TEXT NOT NULL DEFAULT '[]',
      issue_type TEXT NOT NULL,
      affected_fields TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      evidence_source TEXT NOT NULL DEFAULT '',
      reporter_name TEXT NOT NULL DEFAULT '',
      reporter_email TEXT NOT NULL DEFAULT '',
      reporter_tier TEXT NOT NULL DEFAULT 'tier1_public',
      status TEXT NOT NULL DEFAULT 'open',
      disposition TEXT NOT NULL DEFAULT '',
      resolution_notes TEXT NOT NULL DEFAULT '',
      resolved_by TEXT NOT NULL DEFAULT '',
      resolved_at TEXT,
      ack_email_status TEXT NOT NULL DEFAULT 'not_requested',
      resolution_email_status TEXT NOT NULL DEFAULT 'not_sent',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_feature_reports_ticket ON feature_reports(ticket_number);
    CREATE INDEX IF NOT EXISTS idx_feature_reports_status ON feature_reports(status);
    CREATE INDEX IF NOT EXISTS idx_feature_reports_created ON feature_reports(created_at);
  `);

  // Safe additive migration for existing SQLite files created before is_deleted existed
  const colsRes = await client.execute("PRAGMA table_info(power_plants);");
  const colNames = new Set(colsRes.rows.map((r) => String(r.name ?? "")));
  if (!colNames.has("is_deleted")) {
    await client.execute("ALTER TABLE power_plants ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("deleted_at")) {
    await client.execute("ALTER TABLE power_plants ADD COLUMN deleted_at TEXT;");
  }

  if (client === cachedClient) {
    schemaInitialized = true;
  }
}

/**
 * Helper for isolated unit tests using an in-memory or temp SQLite DB.
 */
export async function createIsolatedDb(url = ":memory:"): Promise<{ client: Client; db: CompassDb }> {
  const client = createClient({ url });
  await ensureDatabaseSchema(client);
  const db = drizzle(client, { schema });
  return { client, db };
}
