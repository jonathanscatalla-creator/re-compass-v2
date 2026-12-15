import { describe, expect, it } from "vitest";
import { createIsolatedDb } from "@/db";
import {
  authenticateAdmin,
  claimFirstRunAdmin,
  getAdminAuthStatus,
  revokeAdminToken,
  verifyAdminToken,
} from "@/lib/auth/adminAuth";
import {
  createPlant,
  deletePlant,
  listPlantsAsGeoJson,
  restorePlant,
  updatePlant,
  verifyAuditChain,
} from "@/services/plantAuditService";
import {
  addLayerFeature,
  deleteLayerFeature,
  getMergedLayerGeoJson,
  listRecentSpatialAuditLog,
  modifyLayerFeature,
  restoreLayerFeature,
} from "@/services/layerFeatureService";

describe("Admin Authentication & Session Lifecycle", () => {
  it("restricts admin access strictly to j.catalla@forumforthefuture.org with scrypt verification and session revocation", async () => {
    const prevEnvPass = process.env.ADMIN_PASSCODE;
    const prevEnvEmail = process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSCODE;
    delete process.env.ADMIN_EMAIL;
    try {
      const { db } = await createIsolatedDb(":memory:");

      const beforeStatus = await getAdminAuthStatus(db);
      expect(beforeStatus.mode).toBe("unclaimed");

      // Unauthorized email cannot claim admin access
      await expect(
        claimFirstRunAdmin("admin@rei-ph.org", "TestAdminPass99!", db)
      ).rejects.toThrow("UNAUTHORIZED_ADMIN_EMAIL");

      // Authorized admin email can claim once
      const claimed = await claimFirstRunAdmin(
        "j.catalla@forumforthefuture.org",
        "TestAdminPass99!",
        db
      );
      expect(claimed.token).toBeTruthy();
      expect(claimed.email).toBe("j.catalla@forumforthefuture.org");

      const afterStatus = await getAdminAuthStatus(db);
      expect(afterStatus.mode).toBe("claimed");

      // Second claim must be blocked
      await expect(
        claimFirstRunAdmin("j.catalla@forumforthefuture.org", "AnotherPass123", db)
      ).rejects.toThrow("ALREADY_CLAIMED");

      // Unauthorized email with valid passcode rejected
      await expect(
        authenticateAdmin("admin@rei-ph.org", "TestAdminPass99!", db)
      ).rejects.toThrow("Invalid admin credentials.");

      // Authorized email with wrong passcode rejected
      await expect(
        authenticateAdmin("j.catalla@forumforthefuture.org", "WrongPasscode", db)
      ).rejects.toThrow("Invalid admin credentials.");

      // Valid authorized login issues verifiable session (case-insensitive email)
      const session = await authenticateAdmin(
        "J.Catalla@ForumForTheFuture.org",
        "TestAdminPass99!",
        db
      );
      const verified = await verifyAdminToken(session.token, db);
      expect(verified?.email).toBe("j.catalla@forumforthefuture.org");

      // Revoking invalidates token
      await revokeAdminToken(session.token, db);
      const afterRevoke = await verifyAdminToken(session.token, db);
      expect(afterRevoke).toBeNull();
    } finally {
      if (prevEnvPass !== undefined) process.env.ADMIN_PASSCODE = prevEnvPass;
      if (prevEnvEmail !== undefined) process.env.ADMIN_EMAIL = prevEnvEmail;
    }
  });
});

describe("Admin Feature Database Mutations", () => {
  it("supports creating, editing, removing, and restoring power plants with intact SHA-256 chain", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const created = await createPlant(
      {
        name: "Test Admin Solar Farm",
        technologyType: "Solar",
        capacityMw: 80,
        status: "Proposed",
        latitude: 14.37,
        longitude: 121.25,
        province: "Laguna",
      },
      "admin@rei-ph.org",
      "Added via admin test",
      db
    );

    await updatePlant(
      created.plant.id,
      { capacityMw: 100, status: "Permitted" },
      "admin@rei-ph.org",
      "Updated capacity",
      db
    );

    await deletePlant(created.plant.id, "admin@rei-ph.org", "Duplicate test record", db);

    const activeFc = await listPlantsAsGeoJson(db);
    expect(activeFc.features.some((f) => f.properties?.id === created.plant.id)).toBe(false);

    await restorePlant(created.plant.id, "admin@rei-ph.org", "Reinstated after verification", db);
    const restoredFc = await listPlantsAsGeoJson(db);
    expect(restoredFc.features.some((f) => f.properties?.id === created.plant.id)).toBe(true);

    const verification = await verifyAuditChain(created.plant.id, db);
    expect(verification.isValid).toBe(true);
    expect(verification.totalRevisions).toBe(4);
  });

  it("supports adding, modifying metadata, removing, and restoring spatial layer features", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const initialFc = await getMergedLayerGeoJson("tech_substations", db);
    const initialCount = initialFc.features.length;
    expect(initialCount).toBeGreaterThan(0);

    // Modify baseline feature 0 metadata
    const modified = await modifyLayerFeature(
      "tech_substations",
      "base:0",
      {
        name: "NGCP Biñan 230kV Substation (Upgraded)",
        voltage: "500 kV",
        customAuditTag: "Verified 2026",
      },
      undefined,
      "admin@rei-ph.org",
      "Upgraded voltage metadata",
      db
    );
    expect(modified.mutationState).toBe("modified");

    // Add new custom substation feature
    const added = await addLayerFeature(
      "tech_substations",
      { name: "New Batangas 230kV Tie-In", voltage: "230 kV" },
      { type: "Point", coordinates: [121.05, 13.75] },
      "admin@rei-ph.org",
      "Added new NGCP node",
      db
    );

    const afterAddFc = await getMergedLayerGeoJson("tech_substations", db);
    expect(afterAddFc.features.length).toBe(initialCount + 1);
    expect(afterAddFc.features[0].properties?.voltage).toBe("500 kV");
    expect(afterAddFc.features[0].properties?.customAuditTag).toBe("Verified 2026");

    // Delete baseline feature 1
    await deleteLayerFeature("tech_substations", "base:1", "admin@rei-ph.org", "Decommissioned", db);
    const afterDeleteFc = await getMergedLayerGeoJson("tech_substations", db);
    expect(afterDeleteFc.features.length).toBe(initialCount);

    // Restore baseline feature 1 and delete added feature
    await restoreLayerFeature("tech_substations", "base:1", "admin@rei-ph.org", "Restored", db);
    await deleteLayerFeature("tech_substations", added.featureKey, "admin@rei-ph.org", "Cleanup", db);

    const finalFc = await getMergedLayerGeoJson("tech_substations", db);
    expect(finalFc.features.length).toBe(initialCount);

    const audit = await listRecentSpatialAuditLog(10, db);
    expect(audit.length).toBe(5);
  });
});
