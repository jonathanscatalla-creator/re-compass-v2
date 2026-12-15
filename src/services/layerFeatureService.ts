import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { ensureDatabaseSchema, getDb, type CompassDb } from "@/db";
import {
  spatialFeatureAuditLog,
  spatialFeatureMutations,
  type SpatialFeatureAuditRow,
  type SpatialFeatureMutationRow,
} from "@/db/schema";
import { maskCustomaryFeaturesInCollection } from "@/lib/spatial/communityShield";
import type { AccessTier, LayerDefinition, LayerManifest } from "@/lib/types";

const LAYERS_BASE_DIR = path.resolve(process.cwd(), "public/data/layers");
const MANIFEST_PATH = path.join(LAYERS_BASE_DIR, "manifest.json");

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "_featureKey"]);

export type FeatureMutationState = "baseline" | "modified" | "added" | "deleted";

export interface AdminLayerFeatureRecord {
  featureKey: string;
  layerId: string;
  displayName: string;
  subtitle: string;
  geometryType: string;
  centroid: [number, number] | null;
  properties: Record<string, unknown>;
  geometry: Geometry;
  mutationState: FeatureMutationState;
  changedBy?: string;
  changeReason?: string;
  updatedAt?: string;
}

export interface LayerSummaryCounts {
  layerId: string;
  added: number;
  modified: number;
  deleted: number;
}

export function loadLayerManifest(): LayerManifest {
  const raw = fs.readFileSync(MANIFEST_PATH, "utf8");
  return JSON.parse(raw) as LayerManifest;
}

export function getLayerDefinition(layerId: string): LayerDefinition | null {
  if (!layerId || typeof layerId !== "string") return null;
  const manifest = loadLayerManifest();
  for (const cat of manifest.categories) {
    for (const layer of cat.layers) {
      if (layer.id === layerId) return layer;
    }
  }
  return null;
}

function resolveLayerFilePath(layer: LayerDefinition): string {
  const resolved = path.resolve(LAYERS_BASE_DIR, layer.file);
  if (!resolved.startsWith(LAYERS_BASE_DIR + path.sep)) {
    throw new Error("Invalid layer file path outside layers directory.");
  }
  return resolved;
}

function loadBaseGeoJson(layer: LayerDefinition): FeatureCollection<Geometry> {
  const filePath = resolveLayerFilePath(layer);
  if (!fs.existsSync(filePath)) {
    return { type: "FeatureCollection", features: [] };
  }
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as FeatureCollection<Geometry>;
}

/**
 * Sanitizes untrusted metadata property objects against prototype pollution
 * and overly large payloads while preserving primitive JSON values.
 */
export function sanitizeProperties(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Feature metadata properties must be a JSON object.");
  }
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > 100) {
    throw new Error("A feature cannot have more than 100 metadata properties.");
  }
  const clean: Record<string, unknown> = {};
  for (const [rawKey, value] of entries) {
    const key = rawKey.trim();
    if (!key || key.length > 80 || FORBIDDEN_KEYS.has(key)) continue;
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      clean[key] = typeof value === "string" ? value.slice(0, 2000) : value;
    } else if (Array.isArray(value) || typeof value === "object") {
      clean[key] = JSON.stringify(value).slice(0, 2000);
    }
  }
  return clean;
}

export function validateGeometry(geom: unknown): Geometry {
  if (!geom || typeof geom !== "object" || Array.isArray(geom)) {
    throw new Error("Feature geometry must be a valid GeoJSON Geometry object.");
  }
  const g = geom as { type?: unknown; coordinates?: unknown };
  if (g.type === "Point") {
    if (!Array.isArray(g.coordinates) || g.coordinates.length < 2) {
      throw new Error("Point geometry requires [longitude, latitude] coordinates.");
    }
    const lng = Number(g.coordinates[0]);
    const lat = Number(g.coordinates[1]);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180 || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error("Coordinates out of range (longitude -180..180, latitude -90..90).");
    }
    return { type: "Point", coordinates: [lng, lat] };
  }
  if (g.type === "Polygon" || g.type === "MultiPolygon" || g.type === "LineString" || g.type === "MultiLineString") {
    if (!Array.isArray(g.coordinates) || g.coordinates.length === 0) {
      throw new Error(`${g.type} geometry requires valid coordinates.`);
    }
    return g as Geometry;
  }
  throw new Error("Unsupported GeoJSON geometry type.");
}

function extractCentroid(geometry: Geometry): [number, number] | null {
  try {
    if (geometry.type === "Point" && Array.isArray(geometry.coordinates)) {
      return [Number(geometry.coordinates[0]), Number(geometry.coordinates[1])];
    }
    if (geometry.type === "Polygon" && geometry.coordinates[0]?.length) {
      const ring = geometry.coordinates[0];
      let sumLng = 0;
      let sumLat = 0;
      for (const pt of ring) {
        sumLng += Number(pt[0]);
        sumLat += Number(pt[1]);
      }
      return [Number((sumLng / ring.length).toFixed(5)), Number((sumLat / ring.length).toFixed(5))];
    }
    if (geometry.type === "MultiPolygon" && geometry.coordinates[0]?.[0]?.length) {
      const ring = geometry.coordinates[0][0];
      let sumLng = 0;
      let sumLat = 0;
      for (const pt of ring) {
        sumLng += Number(pt[0]);
        sumLat += Number(pt[1]);
      }
      return [Number((sumLng / ring.length).toFixed(5)), Number((sumLat / ring.length).toFixed(5))];
    }
    if (geometry.type === "LineString" && geometry.coordinates.length) {
      const mid = geometry.coordinates[Math.floor(geometry.coordinates.length / 2)];
      return [Number(mid[0]), Number(mid[1])];
    }
  } catch {
    return null;
  }
  return null;
}

function extractDisplayName(props: Record<string, unknown>, fallbackKey: string): string {
  const candidates = [
    props.projectName,
    props.facilityName,
    props.name,
    props.NAME,
    props.Site_Name,
    props.KBA_NAME,
    props.projectCode,
    props.title,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c.trim();
  }
  return fallbackKey;
}

function extractSubtitle(props: Record<string, unknown>): string {
  const parts: string[] = [];
  const candidates = [
    props.companyName,
    props.technology,
    props.zone,
    props.DESIG_ENG,
    props.voltage,
    props.province,
    props.PROVINCE,
    props.region,
    props.REGION,
    props.corridorId,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0 && !parts.includes(c.trim())) {
      parts.push(c.trim());
    }
    if (parts.length >= 2) break;
  }
  return parts.join(" · ");
}

/**
 * Returns the merged GeoJSON FeatureCollection for Horizon map rendering,
 * applying all persisted SQLite mutations (modify, delete, add).
 */
export async function getMergedLayerGeoJson(
  layerId: string,
  dbArg?: CompassDb
): Promise<FeatureCollection<Geometry>> {
  const layer = getLayerDefinition(layerId);
  if (!layer) {
    throw new Error(`Unknown spatial layer: ${layerId}`);
  }
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const baseFc = loadBaseGeoJson(layer);
  const mutations = await db
    .select()
    .from(spatialFeatureMutations)
    .where(eq(spatialFeatureMutations.layerId, layerId));

  const mutationByKey = new Map<string, SpatialFeatureMutationRow>();
  for (const m of mutations) {
    mutationByKey.set(m.featureKey, m);
  }

  const mergedFeatures: Feature<Geometry>[] = [];

  baseFc.features.forEach((feature, idx) => {
    const key = `base:${idx}`;
    const mut = mutationByKey.get(key);
    if (mut?.action === "delete") {
      return; // Removed by admin
    }
    if (mut?.action === "modify") {
      const mergedProps = mut.propertiesJson
        ? (JSON.parse(mut.propertiesJson) as Record<string, unknown>)
        : ((feature.properties || {}) as Record<string, unknown>);
      const mergedGeom = mut.geometryJson
        ? (JSON.parse(mut.geometryJson) as Geometry)
        : feature.geometry;
      mergedFeatures.push({
        type: "Feature",
        properties: { ...mergedProps, _featureKey: key },
        geometry: mergedGeom,
      });
      return;
    }
    mergedFeatures.push({
      ...feature,
      properties: { ...(feature.properties || {}), _featureKey: key },
    });
  });

  // Append admin-added custom features
  for (const m of mutations) {
    if (m.action === "add" && m.geometryJson) {
      const props = m.propertiesJson ? (JSON.parse(m.propertiesJson) as Record<string, unknown>) : {};
      const geom = JSON.parse(m.geometryJson) as Geometry;
      mergedFeatures.push({
        type: "Feature",
        properties: { ...props, _featureKey: m.featureKey },
        geometry: geom,
      });
    }
  }

  return {
    type: "FeatureCollection",
    features: mergedFeatures,
  };
}

/**
 * Returns the merged GeoJSON FeatureCollection for a given server-verified access tier,
 * enforcing Community Shield 1 km grid masking on ancestral/customary territories for
 * Tier 1 (Public) and Tier 2 (LGU) requests.
 */
export async function getLayerGeoJsonForTier(
  layerId: string,
  tier: AccessTier,
  dbArg?: CompassDb
): Promise<FeatureCollection<Geometry>> {
  const layer = getLayerDefinition(layerId);
  if (!layer) {
    throw new Error(`Unknown spatial layer: ${layerId}`);
  }
  const merged = await getMergedLayerGeoJson(layerId, dbArg);
  return maskCustomaryFeaturesInCollection(merged, layer, tier, 1.0);
}

/**
 * Lists features in a spatial layer for the Admin Database Console,
 * supporting search, mutation-state filtering, and pagination.
 */
export async function listAdminLayerFeatures(
  layerId: string,
  options?: {
    search?: string;
    filter?: "all" | FeatureMutationState;
    page?: number;
    pageSize?: number;
  },
  dbArg?: CompassDb
): Promise<{
  layer: LayerDefinition;
  items: AdminLayerFeatureRecord[];
  total: number;
  page: number;
  pageSize: number;
  counts: { active: number; modified: number; added: number; deleted: number };
  sampleKeys: string[];
}> {
  const layer = getLayerDefinition(layerId);
  if (!layer) {
    throw new Error(`Unknown spatial layer: ${layerId}`);
  }
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const baseFc = loadBaseGeoJson(layer);
  const mutations = await db
    .select()
    .from(spatialFeatureMutations)
    .where(eq(spatialFeatureMutations.layerId, layerId));

  const mutationByKey = new Map<string, SpatialFeatureMutationRow>();
  for (const m of mutations) {
    mutationByKey.set(m.featureKey, m);
  }

  const keySet = new Set<string>();
  const allRecords: AdminLayerFeatureRecord[] = [];
  let activeCount = 0;
  let modifiedCount = 0;
  let addedCount = 0;
  let deletedCount = 0;

  baseFc.features.forEach((feature, idx) => {
    const key = `base:${idx}`;
    const baseProps = (feature.properties || {}) as Record<string, unknown>;
    if (idx < 15) {
      Object.keys(baseProps).forEach((k) => {
        if (!FORBIDDEN_KEYS.has(k)) keySet.add(k);
      });
    }

    const mut = mutationByKey.get(key);
    let mutationState: FeatureMutationState = "baseline";
    let props = baseProps;
    let geometry = feature.geometry;

    if (mut?.action === "delete") {
      mutationState = "deleted";
      deletedCount += 1;
      if (mut.propertiesJson) props = JSON.parse(mut.propertiesJson) as Record<string, unknown>;
    } else if (mut?.action === "modify") {
      mutationState = "modified";
      modifiedCount += 1;
      activeCount += 1;
      if (mut.propertiesJson) props = JSON.parse(mut.propertiesJson) as Record<string, unknown>;
      if (mut.geometryJson) geometry = JSON.parse(mut.geometryJson) as Geometry;
    } else {
      activeCount += 1;
    }

    allRecords.push({
      featureKey: key,
      layerId,
      displayName: extractDisplayName(props, key),
      subtitle: extractSubtitle(props),
      geometryType: geometry?.type || "Unknown",
      centroid: geometry ? extractCentroid(geometry) : null,
      properties: props,
      geometry,
      mutationState,
      changedBy: mut?.changedBy,
      changeReason: mut?.changeReason,
      updatedAt: mut?.updatedAt,
    });
  });

  // Add custom admin-created features at top
  const customRecords: AdminLayerFeatureRecord[] = [];
  for (const mut of mutations) {
    if (mut.action !== "add" || !mut.geometryJson) continue;
    const props = mut.propertiesJson ? (JSON.parse(mut.propertiesJson) as Record<string, unknown>) : {};
    const geometry = JSON.parse(mut.geometryJson) as Geometry;
    addedCount += 1;
    activeCount += 1;
    Object.keys(props).forEach((k) => {
      if (!FORBIDDEN_KEYS.has(k)) keySet.add(k);
    });
    customRecords.push({
      featureKey: mut.featureKey,
      layerId,
      displayName: extractDisplayName(props, mut.featureKey),
      subtitle: extractSubtitle(props),
      geometryType: geometry?.type || "Unknown",
      centroid: extractCentroid(geometry),
      properties: props,
      geometry,
      mutationState: "added",
      changedBy: mut.changedBy,
      changeReason: mut.changeReason,
      updatedAt: mut.updatedAt,
    });
  }

  const combined = [...customRecords, ...allRecords];

  const filter = options?.filter || "all";
  const search = (options?.search || "").trim().toLowerCase();

  const filtered = combined.filter((rec) => {
    if (filter === "all" && rec.mutationState === "deleted") return false;
    if (filter !== "all" && rec.mutationState !== filter) return false;
    if (!search) return true;
    if (rec.displayName.toLowerCase().includes(search)) return true;
    if (rec.subtitle.toLowerCase().includes(search)) return true;
    if (rec.featureKey.toLowerCase().includes(search)) return true;
    return Object.values(rec.properties).some((v) =>
      String(v ?? "").toLowerCase().includes(search)
    );
  });

  const pageSize = Math.min(Math.max(options?.pageSize ?? 25, 5), 100);
  const page = Math.max(options?.page ?? 1, 1);
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return {
    layer,
    items,
    total: filtered.length,
    page,
    pageSize,
    counts: {
      active: activeCount,
      modified: modifiedCount,
      added: addedCount,
      deleted: deletedCount,
    },
    sampleKeys: Array.from(keySet),
  };
}

/**
 * Adds a new feature to any spatial layer and writes an audit log entry.
 */
export async function addLayerFeature(
  layerId: string,
  propertiesInput: unknown,
  geometryInput: unknown,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<AdminLayerFeatureRecord> {
  const layer = getLayerDefinition(layerId);
  if (!layer) throw new Error(`Unknown spatial layer: ${layerId}`);
  if (!reason.trim()) throw new Error("A change reason is required.");

  const properties = sanitizeProperties(propertiesInput);
  const geometry = validateGeometry(geometryInput);
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const featureKey = `custom:${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const displayName = extractDisplayName(properties, featureKey);

  await db.transaction(async (tx) => {
    await tx.insert(spatialFeatureMutations).values({
      id: crypto.randomUUID(),
      layerId,
      featureKey,
      action: "add",
      propertiesJson: JSON.stringify(properties),
      geometryJson: JSON.stringify(geometry),
      changedBy: changedBy.trim() || "admin",
      changeReason: reason.trim(),
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(spatialFeatureAuditLog).values({
      id: crypto.randomUUID(),
      layerId,
      featureKey,
      featureName: displayName,
      action: "add",
      changedBy: changedBy.trim() || "admin",
      changeReason: reason.trim(),
      beforeJson: null,
      afterJson: JSON.stringify({ properties, geometry }),
      timestamp: now,
    });
  });

  return {
    featureKey,
    layerId,
    displayName,
    subtitle: extractSubtitle(properties),
    geometryType: geometry.type,
    centroid: extractCentroid(geometry),
    properties,
    geometry,
    mutationState: "added",
    changedBy: changedBy.trim() || "admin",
    changeReason: reason.trim(),
    updatedAt: now,
  };
}

/**
 * Modifies metadata properties (and optionally geometry) of an existing baseline or custom feature.
 */
export async function modifyLayerFeature(
  layerId: string,
  featureKey: string,
  propertiesInput: unknown,
  geometryInput: unknown | undefined,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<AdminLayerFeatureRecord> {
  const layer = getLayerDefinition(layerId);
  if (!layer) throw new Error(`Unknown spatial layer: ${layerId}`);
  if (!reason.trim()) throw new Error("A change reason is required.");

  const properties = sanitizeProperties(propertiesInput);
  const validatedGeom = geometryInput !== undefined ? validateGeometry(geometryInput) : undefined;

  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const existingMutRows = await db
    .select()
    .from(spatialFeatureMutations)
    .where(
      and(
        eq(spatialFeatureMutations.layerId, layerId),
        eq(spatialFeatureMutations.featureKey, featureKey)
      )
    )
    .limit(1);
  const existingMut = existingMutRows[0];

  let beforeProps: Record<string, unknown> = {};
  let finalGeometry: Geometry;
  let action: "add" | "modify" = "modify";

  if (featureKey.startsWith("custom:")) {
    if (!existingMut || existingMut.action !== "add") {
      throw new Error(`Feature not found: ${featureKey}`);
    }
    action = "add";
    beforeProps = existingMut.propertiesJson
      ? (JSON.parse(existingMut.propertiesJson) as Record<string, unknown>)
      : {};
    finalGeometry =
      validatedGeom ?? (JSON.parse(existingMut.geometryJson || "{}") as Geometry);
  } else if (featureKey.startsWith("base:")) {
    const idx = Number(featureKey.slice(5));
    const baseFc = loadBaseGeoJson(layer);
    const baseFeature = Number.isInteger(idx) ? baseFc.features[idx] : undefined;
    if (!baseFeature) {
      throw new Error(`Baseline feature not found: ${featureKey}`);
    }
    beforeProps = existingMut?.propertiesJson
      ? (JSON.parse(existingMut.propertiesJson) as Record<string, unknown>)
      : ((baseFeature.properties || {}) as Record<string, unknown>);
    finalGeometry =
      validatedGeom ??
      (existingMut?.geometryJson
        ? (JSON.parse(existingMut.geometryJson) as Geometry)
        : baseFeature.geometry);
  } else {
    throw new Error("Invalid feature key format.");
  }

  const now = new Date().toISOString();
  const displayName = extractDisplayName(properties, featureKey);

  await db.transaction(async (tx) => {
    if (existingMut) {
      await tx
        .update(spatialFeatureMutations)
        .set({
          action,
          propertiesJson: JSON.stringify(properties),
          geometryJson: JSON.stringify(finalGeometry),
          changedBy: changedBy.trim() || "admin",
          changeReason: reason.trim(),
          updatedAt: now,
        })
        .where(eq(spatialFeatureMutations.id, existingMut.id));
    } else {
      await tx.insert(spatialFeatureMutations).values({
        id: crypto.randomUUID(),
        layerId,
        featureKey,
        action: "modify",
        propertiesJson: JSON.stringify(properties),
        geometryJson: JSON.stringify(finalGeometry),
        changedBy: changedBy.trim() || "admin",
        changeReason: reason.trim(),
        createdAt: now,
        updatedAt: now,
      });
    }

    await tx.insert(spatialFeatureAuditLog).values({
      id: crypto.randomUUID(),
      layerId,
      featureKey,
      featureName: displayName,
      action: "modify",
      changedBy: changedBy.trim() || "admin",
      changeReason: reason.trim(),
      beforeJson: JSON.stringify(beforeProps),
      afterJson: JSON.stringify(properties),
      timestamp: now,
    });
  });

  return {
    featureKey,
    layerId,
    displayName,
    subtitle: extractSubtitle(properties),
    geometryType: finalGeometry.type,
    centroid: extractCentroid(finalGeometry),
    properties,
    geometry: finalGeometry,
    mutationState: action === "add" ? "added" : "modified",
    changedBy: changedBy.trim() || "admin",
    changeReason: reason.trim(),
    updatedAt: now,
  };
}

/**
 * Removes a feature from the active spatial layer (marks baseline feature deleted
 * or removes custom feature) and records an audit log entry.
 */
export async function deleteLayerFeature(
  layerId: string,
  featureKey: string,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<void> {
  const layer = getLayerDefinition(layerId);
  if (!layer) throw new Error(`Unknown spatial layer: ${layerId}`);
  if (!reason.trim()) throw new Error("A removal reason is required.");

  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const existingMutRows = await db
    .select()
    .from(spatialFeatureMutations)
    .where(
      and(
        eq(spatialFeatureMutations.layerId, layerId),
        eq(spatialFeatureMutations.featureKey, featureKey)
      )
    )
    .limit(1);
  const existingMut = existingMutRows[0];
  const now = new Date().toISOString();

  if (featureKey.startsWith("custom:")) {
    if (!existingMut) throw new Error(`Feature not found: ${featureKey}`);
    const beforeProps = existingMut.propertiesJson
      ? (JSON.parse(existingMut.propertiesJson) as Record<string, unknown>)
      : {};
    const displayName = extractDisplayName(beforeProps, featureKey);

    await db.transaction(async (tx) => {
      await tx.delete(spatialFeatureMutations).where(eq(spatialFeatureMutations.id, existingMut.id));
      await tx.insert(spatialFeatureAuditLog).values({
        id: crypto.randomUUID(),
        layerId,
        featureKey,
        featureName: displayName,
        action: "delete",
        changedBy: changedBy.trim() || "admin",
        changeReason: reason.trim(),
        beforeJson: JSON.stringify(beforeProps),
        afterJson: null,
        timestamp: now,
      });
    });
    return;
  }

  if (featureKey.startsWith("base:")) {
    const idx = Number(featureKey.slice(5));
    const baseFc = loadBaseGeoJson(layer);
    const baseFeature = Number.isInteger(idx) ? baseFc.features[idx] : undefined;
    if (!baseFeature) throw new Error(`Baseline feature not found: ${featureKey}`);

    const beforeProps = existingMut?.propertiesJson
      ? (JSON.parse(existingMut.propertiesJson) as Record<string, unknown>)
      : ((baseFeature.properties || {}) as Record<string, unknown>);
    const displayName = extractDisplayName(beforeProps, featureKey);

    await db.transaction(async (tx) => {
      if (existingMut) {
        await tx
          .update(spatialFeatureMutations)
          .set({
            action: "delete",
            changedBy: changedBy.trim() || "admin",
            changeReason: reason.trim(),
            updatedAt: now,
          })
          .where(eq(spatialFeatureMutations.id, existingMut.id));
      } else {
        await tx.insert(spatialFeatureMutations).values({
          id: crypto.randomUUID(),
          layerId,
          featureKey,
          action: "delete",
          propertiesJson: JSON.stringify(beforeProps),
          geometryJson: null,
          changedBy: changedBy.trim() || "admin",
          changeReason: reason.trim(),
          createdAt: now,
          updatedAt: now,
        });
      }

      await tx.insert(spatialFeatureAuditLog).values({
        id: crypto.randomUUID(),
        layerId,
        featureKey,
        featureName: displayName,
        action: "delete",
        changedBy: changedBy.trim() || "admin",
        changeReason: reason.trim(),
        beforeJson: JSON.stringify(beforeProps),
        afterJson: null,
        timestamp: now,
      });
    });
    return;
  }

  throw new Error("Invalid feature key format.");
}

/**
 * Restores a deleted baseline feature back to baseline state.
 */
export async function restoreLayerFeature(
  layerId: string,
  featureKey: string,
  changedBy: string,
  reason: string,
  dbArg?: CompassDb
): Promise<void> {
  const layer = getLayerDefinition(layerId);
  if (!layer) throw new Error(`Unknown spatial layer: ${layerId}`);
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const existingMutRows = await db
    .select()
    .from(spatialFeatureMutations)
    .where(
      and(
        eq(spatialFeatureMutations.layerId, layerId),
        eq(spatialFeatureMutations.featureKey, featureKey)
      )
    )
    .limit(1);
  const existingMut = existingMutRows[0];
  if (!existingMut) return;

  const now = new Date().toISOString();
  const beforeProps = existingMut.propertiesJson
    ? (JSON.parse(existingMut.propertiesJson) as Record<string, unknown>)
    : {};
  const displayName = extractDisplayName(beforeProps, featureKey);

  await db.transaction(async (tx) => {
    await tx.delete(spatialFeatureMutations).where(eq(spatialFeatureMutations.id, existingMut.id));
    await tx.insert(spatialFeatureAuditLog).values({
      id: crypto.randomUUID(),
      layerId,
      featureKey,
      featureName: displayName,
      action: "restore",
      changedBy: changedBy.trim() || "admin",
      changeReason: reason.trim() || "Restored to baseline by administrator",
      beforeJson: null,
      afterJson: JSON.stringify(beforeProps),
      timestamp: now,
    });
  });
}

export async function getLayerMutationCounts(
  dbArg?: CompassDb
): Promise<Record<string, LayerSummaryCounts>> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();

  const rows = await db
    .select({
      layerId: spatialFeatureMutations.layerId,
      action: spatialFeatureMutations.action,
    })
    .from(spatialFeatureMutations);

  const summary: Record<string, LayerSummaryCounts> = {};
  for (const r of rows) {
    if (!summary[r.layerId]) {
      summary[r.layerId] = { layerId: r.layerId, added: 0, modified: 0, deleted: 0 };
    }
    if (r.action === "add") summary[r.layerId].added += 1;
    else if (r.action === "modify") summary[r.layerId].modified += 1;
    else if (r.action === "delete") summary[r.layerId].deleted += 1;
  }
  return summary;
}

export async function listRecentSpatialAuditLog(
  limit = 50,
  dbArg?: CompassDb
): Promise<SpatialFeatureAuditRow[]> {
  if (!dbArg) await ensureDatabaseSchema();
  const db = dbArg ?? getDb();
  return db
    .select()
    .from(spatialFeatureAuditLog)
    .orderBy(desc(spatialFeatureAuditLog.timestamp))
    .limit(Math.min(Math.max(limit, 1), 200));
}
