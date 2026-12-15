import {
  sqliteTable,
  text,
  real,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

/**
 * Active State Table: stores the latest approved version of each power plant
 * for fast map rendering and filtering. Structured cleanly for future migration
 * to PostgreSQL / PostGIS (swap sqliteTable -> pgTable).
 */
export const powerPlants = sqliteTable(
  "power_plants",
  {
    id: text("id").primaryKey(), // UUID
    plantCode: text("plant_code").notNull().default(""),
    name: text("name").notNull(),
    technologyType: text("technology_type").notNull(),
    technologySubtype: text("technology_subtype").notNull().default(""),
    capacityMw: real("capacity_mw").notNull().default(0),
    dependableMw: real("dependable_mw").notNull().default(0),
    status: text("status").notNull().default("Operational"),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    islandGroup: text("island_group").notNull().default("Luzon"),
    region: text("region").notNull().default(""),
    province: text("province").notNull().default(""),
    municipality: text("municipality").notNull().default(""),
    barangay: text("barangay").notNull().default(""),
    operatingSpv: text("operating_spv").notNull().default(""),
    parentDeveloper: text("parent_developer").notNull().default(""),
    engineModel: text("engine_model").notNull().default(""),
    operatingHours: text("operating_hours").notNull().default(""),
    cod: text("cod").notNull().default(""),
    permitting: text("permitting").notNull().default(""),
    marketType: text("market_type").notNull().default(""),
    sourceDataset: text("source_dataset").notNull().default(""),
    sourceSheet: text("source_sheet").notNull().default(""),
    coordinateSource: text("coordinate_source").notNull().default(""),
    currentVersion: integer("current_version").notNull().default(1),
    latestHash: text("latest_hash").notNull(),
    isDeleted: integer("is_deleted").notNull().default(0),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_power_plants_region_prov").on(table.region, table.province),
    index("idx_power_plants_tech_status").on(table.technologyType, table.status),
  ]
);

/**
 * Append-Only Cryptographic Audit Log:
 * Application layer NEVER performs UPDATE or DELETE on this table.
 * Every creation, edit, or archival appends a new row linked via SHA-256 hash chaining.
 */
export const powerPlantRevisions = sqliteTable(
  "power_plant_revisions",
  {
    revisionId: text("revision_id").primaryKey(), // UUID
    plantId: text("plant_id")
      .notNull()
      .references(() => powerPlants.id, { onDelete: "restrict" }),
    versionNumber: integer("version_number").notNull(),
    changedBy: text("changed_by").notNull(),
    changeReason: text("change_reason").notNull(),
    timestamp: text("timestamp").notNull(), // ISO-8601 UTC
    metadataSnapshot: text("metadata_snapshot").notNull(), // Canonical JSON snapshot
    previousHash: text("previous_hash").notNull(), // "GENESIS" for v1
    currentHash: text("current_hash").notNull(), // SHA-256 hex digest
  },
  (table) => [
    uniqueIndex("uq_plant_version").on(table.plantId, table.versionNumber),
    index("idx_revisions_plant").on(table.plantId),
  ]
);

/**
 * Persisted Admin Mutations for GeoJSON Spatial Feature Layers:
 * Stores add, modify, and delete overrides keyed by (layer_id, feature_key)
 * so admins can manage metadata across every spatial dataset in RE Compass.
 */
export const spatialFeatureMutations = sqliteTable(
  "spatial_feature_mutations",
  {
    id: text("id").primaryKey(),
    layerId: text("layer_id").notNull(),
    featureKey: text("feature_key").notNull(),
    action: text("action").notNull(), // 'add' | 'modify' | 'delete'
    propertiesJson: text("properties_json"), // JSON object of properties
    geometryJson: text("geometry_json"), // GeoJSON Geometry JSON
    changedBy: text("changed_by").notNull(),
    changeReason: text("change_reason").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_layer_feature_key").on(table.layerId, table.featureKey),
    index("idx_spatial_mutations_layer").on(table.layerId),
  ]
);

/**
 * Append-only audit log for admin feature mutations across spatial layers.
 */
export const spatialFeatureAuditLog = sqliteTable(
  "spatial_feature_audit_log",
  {
    id: text("id").primaryKey(),
    layerId: text("layer_id").notNull(),
    featureKey: text("feature_key").notNull(),
    featureName: text("feature_name").notNull().default(""),
    action: text("action").notNull(), // 'add' | 'modify' | 'delete' | 'restore'
    changedBy: text("changed_by").notNull(),
    changeReason: text("change_reason").notNull(),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    timestamp: text("timestamp").notNull(),
  },
  (table) => [
    index("idx_spatial_audit_layer").on(table.layerId),
    index("idx_spatial_audit_time").on(table.timestamp),
  ]
);

/**
 * Admin credentials table for one-time first-run setup when ADMIN_PASSCODE env var is unset.
 */
export const adminCredentials = sqliteTable("admin_credentials", {
  id: text("id").primaryKey(), // 'primary'
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Server-verified admin sessions (stores SHA-256 hash of bearer token, never raw token).
 */
export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    email: text("email").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_admin_sessions_expires").on(table.expiresAt)]
);

/**
 * User-submitted data quality reports for inaccurate or missing feature information,
 * tracked by ticket number and resolved with dispositions in Admin mode.
 */
export const featureReports = sqliteTable(
  "feature_reports",
  {
    id: text("id").primaryKey(),
    ticketNumber: text("ticket_number").notNull(),
    layerId: text("layer_id").notNull().default(""),
    layerName: text("layer_name").notNull().default(""),
    featureKey: text("feature_key").notNull().default(""),
    featureTitle: text("feature_title").notNull(),
    featureKind: text("feature_kind").notNull().default(""),
    coordinatesJson: text("coordinates_json").notNull().default("[]"),
    issueType: text("issue_type").notNull(), // inaccurate_info | missing_info | wrong_location | outdated_status | other
    affectedFields: text("affected_fields").notNull().default(""),
    description: text("description").notNull(),
    evidenceSource: text("evidence_source").notNull().default(""),
    reporterName: text("reporter_name").notNull().default(""),
    reporterEmail: text("reporter_email").notNull().default(""),
    reporterTier: text("reporter_tier").notNull().default("tier1_public"),
    status: text("status").notNull().default("open"), // open | in_review | resolved | dismissed
    disposition: text("disposition").notNull().default(""), // data_corrected | data_added | verified_accurate | duplicate | insufficient_evidence | deferred_source_agency
    resolutionNotes: text("resolution_notes").notNull().default(""),
    resolvedBy: text("resolved_by").notNull().default(""),
    resolvedAt: text("resolved_at"),
    ackEmailStatus: text("ack_email_status").notNull().default("not_requested"), // not_requested | sent | skipped_no_smtp | failed
    resolutionEmailStatus: text("resolution_email_status").notNull().default("not_sent"), // not_sent | sent | skipped_no_smtp | failed
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_feature_reports_ticket").on(table.ticketNumber),
    index("idx_feature_reports_status").on(table.status),
    index("idx_feature_reports_created").on(table.createdAt),
  ]
);

export type PowerPlantRow = typeof powerPlants.$inferSelect;
export type NewPowerPlantRow = typeof powerPlants.$inferInsert;
export type PowerPlantRevisionRow = typeof powerPlantRevisions.$inferSelect;
export type NewPowerPlantRevisionRow = typeof powerPlantRevisions.$inferInsert;
export type SpatialFeatureMutationRow = typeof spatialFeatureMutations.$inferSelect;
export type SpatialFeatureAuditRow = typeof spatialFeatureAuditLog.$inferSelect;
export type FeatureReportRow = typeof featureReports.$inferSelect;
export type NewFeatureReportRow = typeof featureReports.$inferInsert;
