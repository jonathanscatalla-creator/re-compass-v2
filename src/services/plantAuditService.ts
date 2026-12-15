import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { FeatureCollection, Point } from "geojson";
import { ensureDatabaseSchema, getDb, type CompassDb } from "@/db";
import {
  powerPlantRevisions,
  powerPlants,
  type PowerPlantRevisionRow,
  type PowerPlantRow,
} from "@/db/schema";
import { canViewUnmaskedAncestralForTier } from "@/lib/auth/tierAuth";
import type { AccessTier } from "@/lib/types";

export interface PlantMetadataInput {
  plantCode?: string;
  name: string;
  technologyType: string;
  technologySubtype?: string;
  capacityMw: number;
  dependableMw?: number;
  status: string;
  latitude: number;
  longitude: number;
  islandGroup?: string;
  region?: string;
  province?: string;
  municipality?: string;
  barangay?: string;
  operatingSpv?: string;
  parentDeveloper?: string;
  engineModel?: string;
  operatingHours?: string;
  cod?: string;
  permitting?: string;
  marketType?: string;
  sourceDataset?: string;
  sourceSheet?: string;
  coordinateSource?: string;
}

export interface PlantMetadataSnapshot {
  plantCode: string;
  name: string;
  technologyType: string;
  technologySubtype: string;
  capacityMw: number;
  dependableMw: number;
  status: string;
  latitude: number;
  longitude: number;
  islandGroup: string;
  region: string;
  province: string;
  municipality: string;
  barangay: string;
  operatingSpv: string;
  parentDeveloper: string;
  engineModel: string;
  operatingHours: string;
  cod: string;
  permitting: string;
  marketType: string;
  sourceDataset: string;
  sourceSheet: string;
  coordinateSource: string;
}

export interface FieldDiff {
  field: string;
  label: string;
  before: string | number | null;
  after: string | number | null;
}

export interface RevisionWithDiff {
  revisionId: string;
  plantId: string;
  versionNumber: number;
  changedBy: string;
  changeReason: string;
  timestamp: string;
  previousHash: string;
  currentHash: string;
  snapshot: PlantMetadataSnapshot;
  diffs: FieldDiff[];
}

export interface AuditChainVerification {
  isValid: boolean;
  brokenAtVersion?: number;
  reason?: string;
  totalRevisions: number;
  latestHash?: string;
}

const FIELD_LABELS: Record<keyof PlantMetadataSnapshot, string> = {
  plantCode: "Plant Code",
  name: "Facility Name",
  technologyType: "Technology / Fuel Type",
  technologySubtype: "Technology Sub-Type",
  capacityMw: "Installed Capacity (MW)",
  dependableMw: "Dependable Capacity (MW)",
  status: "Status",
  latitude: "Latitude",
  longitude: "Longitude",
  islandGroup: "Island Group",
  region: "Region",
  province: "Province",
  municipality: "Municipality / City",
  barangay: "Barangay",
  operatingSpv: "Operating SPV / Division",
  parentDeveloper: "Parent Developer",
  engineModel: "Engine / Unit Model",
  operatingHours: "Operating Hours / Day",
  cod: "Actual / Target COD",
  permitting: "Permitting Framework",
  marketType: "Contract / Market Type",
  sourceDataset: "Source Dataset",
  sourceSheet: "Source Sheet",
  coordinateSource: "Coordinate Source",
};

/**
 * Produces deterministic canonical JSON (keys sorted lexicographically at every depth).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/**
 * Deterministic SHA-256 hex digest computed from:
 * plant_id + version_number + timestamp + canonical_json(metadata_snapshot) + previous_hash
 */
export function computeRevisionHash(params: {
  plantId: string;
  versionNumber: number;
  timestamp: string;
  metadataSnapshot: PlantMetadataSnapshot | string;
  previousHash: string;
}): string {
  const canonicalSnapshot =
    typeof params.metadataSnapshot === "string"
      ? canonicalJson(JSON.parse(params.metadataSnapshot))
      : canonicalJson(params.metadataSnapshot);

  const payload = `${params.plantId}|${params.versionNumber}|${params.timestamp}|${canonicalSnapshot}|${params.previousHash}`;
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

function validateCoordinates(lat: number, lng: number) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error("Latitude must be a valid number between -90 and 90.");
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error("Longitude must be a valid number between -180 and 180.");
  }
}

function toSnapshot(input: PlantMetadataInput): PlantMetadataSnapshot {
  const latitude = Number(input.latitude);
  const longitude = Number(input.longitude);
  validateCoordinates(latitude, longitude);

  const capacityMw = Number(input.capacityMw ?? 0);
  const dependableMw = Number(input.dependableMw ?? 0);

  return {
    plantCode: String(input.plantCode ?? "").slice(0, 120),
    name: String(input.name ?? "").trim().slice(0, 240),
    technologyType: String(input.technologyType ?? "Other").trim().slice(0, 120),
    technologySubtype: String(input.technologySubtype ?? "").slice(0, 160),
    capacityMw: Number.isFinite(capacityMw) && capacityMw >= 0 ? capacityMw : 0,
    dependableMw: Number.isFinite(dependableMw) && dependableMw >= 0 ? dependableMw : 0,
    status: String(input.status ?? "Operational").trim().slice(0, 100),
    latitude,
    longitude,
    islandGroup: String(input.islandGroup ?? "Luzon").slice(0, 60),
    region: String(input.region ?? "").slice(0, 120),
    province: String(input.province ?? "").slice(0, 120),
    municipality: String(input.municipality ?? "").slice(0, 120),
    barangay: String(input.barangay ?? "").slice(0, 120),
    operatingSpv: String(input.operatingSpv ?? "").slice(0, 200),
    parentDeveloper: String(input.parentDeveloper ?? "").slice(0, 200),
    engineModel: String(input.engineModel ?? "").slice(0, 200),
    operatingHours: String(input.operatingHours ?? "").slice(0, 80),
    cod: String(input.cod ?? "").slice(0, 80),
    permitting: String(input.permitting ?? "").slice(0, 200),
    marketType: String(input.marketType ?? "").slice(0, 120),
    sourceDataset: String(input.sourceDataset ?? "").slice(0, 200),
    sourceSheet: String(input.sourceSheet ?? "").slice(0, 160),
    coordinateSource: String(input.coordinateSource ?? "").slice(0, 160),
  };
}

function rowToSnapshot(row: PowerPlantRow): PlantMetadataSnapshot {
  return {
    plantCode: row.plantCode,
    name: row.name,
    technologyType: row.technologyType,
    technologySubtype: row.technologySubtype,
    capacityMw: row.capacityMw,
    dependableMw: row.dependableMw,
    status: row.status,
    latitude: row.latitude,
    longitude: row.longitude,
    islandGroup: row.islandGroup,
    region: row.region,
    province: row.province,
    municipality: row.municipality,
    barangay: row.barangay,
    operatingSpv: row.operatingSpv,
    parentDeveloper: row.parentDeveloper,
    engineModel: row.engineModel,
    operatingHours: row.operatingHours,
    cod: row.cod,
    permitting: row.permitting,
    marketType: row.marketType,
    sourceDataset: row.sourceDataset,
    sourceSheet: row.sourceSheet,
    coordinateSource: row.coordinateSource,
  };
}

function computeSnapshotDiff(
  prev: PlantMetadataSnapshot | null,
  next: PlantMetadataSnapshot
): FieldDiff[] {
  if (!prev) return [];
  const diffs: FieldDiff[] = [];
  (Object.keys(FIELD_LABELS) as (keyof PlantMetadataSnapshot)[]).forEach((key) => {
    if (prev[key] !== next[key]) {
      diffs.push({
        field: key,
        label: FIELD_LABELS[key],
        before: prev[key] ?? null,
        after: next[key] ?? null,
      });
    }
  });
  return diffs;
}

/**
 * Inserts a new power plant into `power_plants` and appends Version 1 (GENESIS)
 * into `power_plant_revisions` within a single atomic transaction.
 */
export async function createPlant(
  data: PlantMetadataInput,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<{ plant: PowerPlantRow; revision: PowerPlantRevisionRow }> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  if (!data.name || !data.name.trim()) {
    throw new Error("Facility name is required.");
  }

  const plantId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const snapshot = toSnapshot(data);
  const metadataSnapshot = canonicalJson(snapshot);
  const previousHash = "GENESIS";
  const currentHash = computeRevisionHash({
    plantId,
    versionNumber: 1,
    timestamp,
    metadataSnapshot,
    previousHash,
  });

  const plantRecord: PowerPlantRow = {
    id: plantId,
    ...snapshot,
    currentVersion: 1,
    latestHash: currentHash,
    isDeleted: 0,
    deletedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const revisionRecord: PowerPlantRevisionRow = {
    revisionId,
    plantId,
    versionNumber: 1,
    changedBy: changedBy.trim() || "system",
    changeReason: reason.trim() || "Initial plant record created",
    timestamp,
    metadataSnapshot,
    previousHash,
    currentHash,
  };

  await db.transaction(async (tx) => {
    await tx.insert(powerPlants).values(plantRecord);
    await tx.insert(powerPlantRevisions).values(revisionRecord);
  });

  return { plant: plantRecord, revision: revisionRecord };
}

/**
 * Fetches latest revision, increments version_number, computes chained SHA-256 hash,
 * appends new row to `power_plant_revisions` (append-only!), and updates `power_plants`
 * inside a single atomic transaction.
 */
export async function updatePlant(
  plantId: string,
  updatedData: Partial<PlantMetadataInput>,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<{ plant: PowerPlantRow; revision: PowerPlantRevisionRow }> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  if (!reason || !reason.trim()) {
    throw new Error("A change reason is required to record a power plant revision.");
  }

  return await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(powerPlants)
      .where(eq(powerPlants.id, plantId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new Error(`Power plant not found: ${plantId}`);
    }

    const latestRevRows = await tx
      .select()
      .from(powerPlantRevisions)
      .where(eq(powerPlantRevisions.plantId, plantId))
      .orderBy(desc(powerPlantRevisions.versionNumber))
      .limit(1);

    const latestRev = latestRevRows[0];
    const nextVersion = latestRev ? latestRev.versionNumber + 1 : existing.currentVersion + 1;
    const previousHash = latestRev ? latestRev.currentHash : existing.latestHash;

    const mergedSnapshot = toSnapshot({
      ...rowToSnapshot(existing),
      ...updatedData,
    });
    const timestamp = new Date().toISOString();
    const metadataSnapshot = canonicalJson(mergedSnapshot);
    const currentHash = computeRevisionHash({
      plantId,
      versionNumber: nextVersion,
      timestamp,
      metadataSnapshot,
      previousHash,
    });

    const newRevision: PowerPlantRevisionRow = {
      revisionId: crypto.randomUUID(),
      plantId,
      versionNumber: nextVersion,
      changedBy: changedBy.trim() || "admin",
      changeReason: reason.trim(),
      timestamp,
      metadataSnapshot,
      previousHash,
      currentHash,
    };

    // Append-only INSERT to power_plant_revisions (never UPDATE or DELETE)
    await tx.insert(powerPlantRevisions).values(newRevision);

    // Update active state row in power_plants
    const updatedPlant: PowerPlantRow = {
      ...existing,
      ...mergedSnapshot,
      currentVersion: nextVersion,
      latestHash: currentHash,
      updatedAt: timestamp,
    };

    await tx
      .update(powerPlants)
      .set({
        ...mergedSnapshot,
        currentVersion: nextVersion,
        latestHash: currentHash,
        updatedAt: timestamp,
      })
      .where(eq(powerPlants.id, plantId));

    return { plant: updatedPlant, revision: newRevision };
  });
}

/**
 * Removes a power plant from active map & inventory views while appending
 * a SHA-256 hashed archival revision to preserve the tamper-evident audit chain.
 */
export async function deletePlant(
  plantId: string,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<{ plant: PowerPlantRow; revision: PowerPlantRevisionRow }> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  if (!reason || !reason.trim()) {
    throw new Error("A removal reason is required for the audit log.");
  }

  return await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(powerPlants)
      .where(eq(powerPlants.id, plantId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new Error(`Power plant not found: ${plantId}`);
    }

    const latestRevRows = await tx
      .select()
      .from(powerPlantRevisions)
      .where(eq(powerPlantRevisions.plantId, plantId))
      .orderBy(desc(powerPlantRevisions.versionNumber))
      .limit(1);

    const latestRev = latestRevRows[0];
    const nextVersion = latestRev ? latestRev.versionNumber + 1 : existing.currentVersion + 1;
    const previousHash = latestRev ? latestRev.currentHash : existing.latestHash;
    const snapshot = rowToSnapshot(existing);
    const timestamp = new Date().toISOString();
    const metadataSnapshot = canonicalJson(snapshot);

    const currentHash = computeRevisionHash({
      plantId,
      versionNumber: nextVersion,
      timestamp,
      metadataSnapshot,
      previousHash,
    });

    const newRevision: PowerPlantRevisionRow = {
      revisionId: crypto.randomUUID(),
      plantId,
      versionNumber: nextVersion,
      changedBy: changedBy.trim() || "admin",
      changeReason: `[REMOVED] ${reason.trim()}`,
      timestamp,
      metadataSnapshot,
      previousHash,
      currentHash,
    };

    await tx.insert(powerPlantRevisions).values(newRevision);

    const updatedPlant: PowerPlantRow = {
      ...existing,
      currentVersion: nextVersion,
      latestHash: currentHash,
      isDeleted: 1,
      deletedAt: timestamp,
      updatedAt: timestamp,
    };

    await tx
      .update(powerPlants)
      .set({
        currentVersion: nextVersion,
        latestHash: currentHash,
        isDeleted: 1,
        deletedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(powerPlants.id, plantId));

    return { plant: updatedPlant, revision: newRevision };
  });
}

/**
 * Restores a previously removed power plant to active state with an audit revision.
 */
export async function restorePlant(
  plantId: string,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<{ plant: PowerPlantRow; revision: PowerPlantRevisionRow }> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  return await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(powerPlants)
      .where(eq(powerPlants.id, plantId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new Error(`Power plant not found: ${plantId}`);
    }

    const latestRevRows = await tx
      .select()
      .from(powerPlantRevisions)
      .where(eq(powerPlantRevisions.plantId, plantId))
      .orderBy(desc(powerPlantRevisions.versionNumber))
      .limit(1);

    const latestRev = latestRevRows[0];
    const nextVersion = latestRev ? latestRev.versionNumber + 1 : existing.currentVersion + 1;
    const previousHash = latestRev ? latestRev.currentHash : existing.latestHash;
    const snapshot = rowToSnapshot(existing);
    const timestamp = new Date().toISOString();
    const metadataSnapshot = canonicalJson(snapshot);

    const currentHash = computeRevisionHash({
      plantId,
      versionNumber: nextVersion,
      timestamp,
      metadataSnapshot,
      previousHash,
    });

    const newRevision: PowerPlantRevisionRow = {
      revisionId: crypto.randomUUID(),
      plantId,
      versionNumber: nextVersion,
      changedBy: changedBy.trim() || "admin",
      changeReason: `[RESTORED] ${reason.trim() || "Restored by administrator"}`,
      timestamp,
      metadataSnapshot,
      previousHash,
      currentHash,
    };

    await tx.insert(powerPlantRevisions).values(newRevision);

    const updatedPlant: PowerPlantRow = {
      ...existing,
      currentVersion: nextVersion,
      latestHash: currentHash,
      isDeleted: 0,
      deletedAt: null,
      updatedAt: timestamp,
    };

    await tx
      .update(powerPlants)
      .set({
        currentVersion: nextVersion,
        latestHash: currentHash,
        isDeleted: 0,
        deletedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(powerPlants.id, plantId));

    return { plant: updatedPlant, revision: newRevision };
  });
}

/**
 * Returns all revisions for a specific power plant in chronological order (v1 -> latest)
 * with field-by-field diffs between consecutive versions.
 */
export async function getPlantHistory(
  plantId: string,
  dbArg?: CompassDb
): Promise<RevisionWithDiff[]> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const rows = await db
    .select()
    .from(powerPlantRevisions)
    .where(eq(powerPlantRevisions.plantId, plantId))
    .orderBy(asc(powerPlantRevisions.versionNumber));

  let prevSnapshot: PlantMetadataSnapshot | null = null;
  return rows.map((row) => {
    const snapshot = JSON.parse(row.metadataSnapshot) as PlantMetadataSnapshot;
    const diffs = computeSnapshotDiff(prevSnapshot, snapshot);
    prevSnapshot = snapshot;
    return {
      revisionId: row.revisionId,
      plantId: row.plantId,
      versionNumber: row.versionNumber,
      changedBy: row.changedBy,
      changeReason: row.changeReason,
      timestamp: row.timestamp,
      previousHash: row.previousHash,
      currentHash: row.currentHash,
      snapshot,
      diffs,
    };
  });
}

/**
 * Cryptographically verifies the entire SHA-256 hash chain for a power plant
 * from Version 1 (GENESIS) through the latest revision.
 */
export async function verifyAuditChain(
  plantId: string,
  dbArg?: CompassDb
): Promise<AuditChainVerification> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const rows = await db
    .select()
    .from(powerPlantRevisions)
    .where(eq(powerPlantRevisions.plantId, plantId))
    .orderBy(asc(powerPlantRevisions.versionNumber));

  if (rows.length === 0) {
    return {
      isValid: false,
      brokenAtVersion: 1,
      reason: "No audit revisions found for this power plant.",
      totalRevisions: 0,
    };
  }

  let expectedPrevHash = "GENESIS";

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const expectedVersion = i + 1;

    if (row.versionNumber !== expectedVersion) {
      return {
        isValid: false,
        brokenAtVersion: expectedVersion,
        reason: `Version sequence gap: expected v${expectedVersion}, found v${row.versionNumber}.`,
        totalRevisions: rows.length,
      };
    }

    if (row.previousHash !== expectedPrevHash) {
      return {
        isValid: false,
        brokenAtVersion: row.versionNumber,
        reason: `Broken hash link at v${row.versionNumber}: previous_hash does not match prior version's current_hash.`,
        totalRevisions: rows.length,
      };
    }

    let recomputedHash = "";
    try {
      recomputedHash = computeRevisionHash({
        plantId: row.plantId,
        versionNumber: row.versionNumber,
        timestamp: row.timestamp,
        metadataSnapshot: row.metadataSnapshot,
        previousHash: row.previousHash,
      });
    } catch {
      return {
        isValid: false,
        brokenAtVersion: row.versionNumber,
        reason: `Corrupted metadata_snapshot JSON at v${row.versionNumber}.`,
        totalRevisions: rows.length,
      };
    }

    if (recomputedHash !== row.currentHash) {
      return {
        isValid: false,
        brokenAtVersion: row.versionNumber,
        reason: `SHA-256 digest mismatch at v${row.versionNumber}: stored data was altered.`,
        totalRevisions: rows.length,
      };
    }

    expectedPrevHash = row.currentHash;
  }

  return {
    isValid: true,
    totalRevisions: rows.length,
    latestHash: expectedPrevHash,
  };
}

let seedPromise: Promise<number> | null = null;

/**
 * Seeds all power plants from the GeoJSON inventory into SQLite as Version 1 (GENESIS)
 * records if the `power_plants` table is currently empty.
 */
export async function seedPowerPlantsIfEmpty(dbArg?: CompassDb): Promise<number> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const existingCountRows = await db
    .select({ count: sql<number>`count(*)` })
    .from(powerPlants);
  const existingCount = Number(existingCountRows[0]?.count ?? 0);
  if (existingCount > 0) return existingCount;

  if (!dbArg && seedPromise) return seedPromise;

  const runSeed = async () => {
    const geoPath = path.resolve(
      process.cwd(),
      "public/data/layers/technical/power_plants_inventory.geojson"
    );
    if (!fs.existsSync(geoPath)) return 0;

    const fc = JSON.parse(fs.readFileSync(geoPath, "utf8")) as FeatureCollection<Point>;
    const timestamp = new Date().toISOString();

    const plantRows: PowerPlantRow[] = [];
    const revisionRows: PowerPlantRevisionRow[] = [];

    for (const f of fc.features) {
      if (!f.geometry || f.geometry.type !== "Point") continue;
      const p = (f.properties || {}) as Record<string, unknown>;
      const [lng, lat] = f.geometry.coordinates;

      const plantId = crypto.randomUUID();
      const snapshot = toSnapshot({
        plantCode: String(p.plantCode || p.name || ""),
        name: String(p.facilityName || p.name || "Unnamed Power Plant"),
        technologyType: String(p.fuelType || "Other"),
        technologySubtype: String(p.technology || p.fuelType || ""),
        capacityMw: Number(p.installedMw ?? 0) || 0,
        dependableMw: Number(p.dependableMw ?? 0) || 0,
        status: String(p.status || "Operational"),
        latitude: Number(lat),
        longitude: Number(lng),
        islandGroup: String(p.grid || "Luzon").toLowerCase().includes("visayas")
          ? "Visayas"
          : String(p.grid || "Luzon").toLowerCase().includes("mindanao")
          ? "Mindanao"
          : "Luzon",
        region: String(p.region || ""),
        province: String(p.province || ""),
        municipality: String(p.municipality || ""),
        barangay: String(p.barangay || ""),
        operatingSpv: String(p.operatingSpv || ""),
        parentDeveloper: String(p.parentDeveloper || ""),
        engineModel: String(p.engineModel || ""),
        operatingHours: String(p.operatingHours || ""),
        cod: String(p.cod || ""),
        permitting: String(p.permitting || ""),
        marketType: String(p.marketType || ""),
        sourceDataset: String(p.sourceDataset || "RE Compass Inventory"),
        sourceSheet: String(p.sourceSheet || ""),
        coordinateSource: String(p.coordinateSource || "OpenStreetMap"),
      });

      const metadataSnapshot = canonicalJson(snapshot);
      const currentHash = computeRevisionHash({
        plantId,
        versionNumber: 1,
        timestamp,
        metadataSnapshot,
        previousHash: "GENESIS",
      });

      plantRows.push({
        id: plantId,
        ...snapshot,
        currentVersion: 1,
        latestHash: currentHash,
        isDeleted: 0,
        deletedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });

      revisionRows.push({
        revisionId: crypto.randomUUID(),
        plantId,
        versionNumber: 1,
        changedBy: "system_seed_migration",
        changeReason: `Initial GENESIS import from ${snapshot.sourceDataset || "RE Compass Inventory"} (${snapshot.sourceSheet || "Baseline"})`,
        timestamp,
        metadataSnapshot,
        previousHash: "GENESIS",
        currentHash,
      });
    }

    await db.transaction(async (tx) => {
      const check = await tx.select({ count: sql<number>`count(*)` }).from(powerPlants);
      if (Number(check[0]?.count ?? 0) > 0) return;

      const chunkSize = 50;
      for (let i = 0; i < plantRows.length; i += chunkSize) {
        await tx.insert(powerPlants).values(plantRows.slice(i, i + chunkSize));
        await tx.insert(powerPlantRevisions).values(revisionRows.slice(i, i + chunkSize));
      }
    });

    return plantRows.length;
  };

  if (!dbArg) {
    seedPromise = runSeed().finally(() => {
      seedPromise = null;
    });
    return seedPromise;
  }

  return runSeed();
}

export async function getPlantById(
  plantId: string,
  dbArg?: CompassDb
): Promise<PowerPlantRow | null> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  const rows = await db
    .select()
    .from(powerPlants)
    .where(eq(powerPlants.id, plantId))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Lists all power plants for the Admin Database Console (active or including removed).
 */
export async function listPlantRows(
  options?: { includeDeleted?: boolean },
  dbArg?: CompassDb
): Promise<PowerPlantRow[]> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  await seedPowerPlantsIfEmpty(db);

  if (options?.includeDeleted) {
    return db.select().from(powerPlants).orderBy(desc(powerPlants.updatedAt));
  }
  return db
    .select()
    .from(powerPlants)
    .where(eq(powerPlants.isDeleted, 0))
    .orderBy(desc(powerPlants.updatedAt));
}

/**
 * Loads all active (non-deleted) power plants from SQLite and serializes them as GeoJSON
 * for Horizon's map & bubble rendering.
 */
export async function listPlantsAsGeoJson(
  dbArg?: CompassDb
): Promise<FeatureCollection<Point>> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  await seedPowerPlantsIfEmpty(db);

  const rows = await db.select().from(powerPlants).where(eq(powerPlants.isDeleted, 0));

  return {
    type: "FeatureCollection",
    features: rows.map((r) => ({
      type: "Feature",
      properties: {
        id: r.id,
        name: r.plantCode || r.name,
        plantCode: r.plantCode,
        facilityName: r.name,
        fuelType: r.technologyType,
        technology: r.technologySubtype || r.technologyType,
        installedMw: r.capacityMw,
        dependableMw: r.dependableMw,
        status: r.status,
        grid: r.islandGroup,
        islandGroup: r.islandGroup,
        region: r.region,
        province: r.province,
        municipality: r.municipality,
        barangay: r.barangay,
        operatingSpv: r.operatingSpv,
        parentDeveloper: r.parentDeveloper,
        engineModel: r.engineModel,
        operatingHours: r.operatingHours,
        cod: r.cod,
        permitting: r.permitting,
        marketType: r.marketType,
        sourceDataset: r.sourceDataset,
        sourceSheet: r.sourceSheet,
        coordinateSource: r.coordinateSource,
        currentVersion: r.currentVersion,
        latestHash: r.latestHash,
        updatedAt: r.updatedAt,
      },
      geometry: {
        type: "Point",
        coordinates: [r.longitude, r.latitude],
      },
    })),
  };
}

function isSensitivePlantRow(row: PowerPlantRow): boolean {
  const haystack = `${row.coordinateSource} ${row.permitting} ${row.sourceDataset}`.toLowerCase();
  return (
    haystack.includes("customary") ||
    haystack.includes("community shield") ||
    haystack.includes("sensitivecoordinates") ||
    haystack.includes("confidential")
  );
}

export function sanitizePlantRowForTier(
  row: PowerPlantRow,
  tier: AccessTier
): PowerPlantRow {
  if (canViewUnmaskedAncestralForTier(tier) || !isSensitivePlantRow(row)) {
    return row;
  }
  return {
    ...row,
    latitude: Number((Math.round(row.latitude / 0.01) * 0.01).toFixed(4)),
    longitude: Number((Math.round(row.longitude / 0.01) * 0.01).toFixed(4)),
    barangay: "",
    coordinateSource: "1km Community Shield Grid",
  };
}

export async function listPlantsAsGeoJsonForTier(
  tier: AccessTier,
  dbArg?: CompassDb
): Promise<FeatureCollection<Point>> {
  const fc = await listPlantsAsGeoJson(dbArg);
  if (canViewUnmaskedAncestralForTier(tier)) {
    return fc;
  }
  return {
    type: "FeatureCollection",
    features: fc.features.map((f) => {
      const p = (f.properties || {}) as Record<string, unknown>;
      const haystack = `${p.coordinateSource || ""} ${p.permitting || ""} ${p.sourceDataset || ""}`.toLowerCase();
      const sensitive =
        haystack.includes("customary") ||
        haystack.includes("community shield") ||
        haystack.includes("sensitivecoordinates") ||
        haystack.includes("confidential");
      if (!sensitive) return f;
      const [lng, lat] = f.geometry.coordinates;
      return {
        ...f,
        properties: {
          ...p,
          barangay: "",
          coordinateSource: "1km Community Shield Grid",
          maskedByCommunityShield: true,
        },
        geometry: {
          type: "Point",
          coordinates: [
            Number((Math.round(lng / 0.01) * 0.01).toFixed(4)),
            Number((Math.round(lat / 0.01) * 0.01).toFixed(4)),
          ],
        },
      };
    }),
  };
}
