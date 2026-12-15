import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createIsolatedDb } from "@/db";
import { powerPlantRevisions } from "@/db/schema";
import {
  createPlant,
  getPlantHistory,
  updatePlant,
  verifyAuditChain,
} from "@/services/plantAuditService";

describe("Power Plant Persistent DB & SHA-256 Audit Chain", () => {
  it("creates v1 GENESIS revision, appends chained v2/v3 revisions with diffs, and verifies chain", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const created = await createPlant(
      {
        name: "Bataan Solar Verification Plant",
        technologyType: "Solar",
        capacityMw: 50,
        dependableMw: 42,
        status: "Proposed",
        latitude: 14.65,
        longitude: 120.52,
        province: "Bataan",
        region: "Region III",
      },
      "admin_mock",
      "Initial baseline entry",
      db
    );

    expect(created.plant.currentVersion).toBe(1);
    expect(created.revision.previousHash).toBe("GENESIS");
    expect(created.revision.currentHash).toMatch(/^[a-f0-9]{64}$/);

    // Revision 2
    const v2 = await updatePlant(
      created.plant.id,
      { capacityMw: 75, status: "Permitted" },
      "ground_truth_verifier",
      "Capacity expanded to 75 MW after ECC approval",
      db
    );
    expect(v2.plant.currentVersion).toBe(2);
    expect(v2.revision.previousHash).toBe(created.revision.currentHash);

    // Revision 3
    const v3 = await updatePlant(
      created.plant.id,
      { status: "Operational" },
      "doe_sync_bot",
      "Commissioned to Luzon Grid",
      db
    );
    expect(v3.plant.currentVersion).toBe(3);
    expect(v3.revision.previousHash).toBe(v2.revision.currentHash);

    const history = await getPlantHistory(created.plant.id, db);
    expect(history.length).toBe(3);
    expect(history[0].diffs.length).toBe(0);
    expect(history[1].diffs.map((d) => d.field)).toContain("capacityMw");
    expect(history[1].diffs.map((d) => d.field)).toContain("status");
    expect(history[2].diffs.map((d) => d.field)).toEqual(["status"]);

    const verification = await verifyAuditChain(created.plant.id, db);
    expect(verification.isValid).toBe(true);
    expect(verification.totalRevisions).toBe(3);
    expect(verification.latestHash).toBe(v3.revision.currentHash);
  });

  it("detects tampering when a historical revision snapshot is modified directly in SQLite", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const created = await createPlant(
      {
        name: "Guimaras Offshore Wind Test",
        technologyType: "Wind",
        capacityMw: 300,
        status: "Proposed",
        latitude: 10.58,
        longitude: 122.74,
        province: "Guimaras",
        region: "Region VI",
      },
      "admin_mock",
      "Initial entry",
      db
    );

    await updatePlant(
      created.plant.id,
      { capacityMw: 350 },
      "ground_truth_verifier",
      "Updated turbine layout",
      db
    );

    // Simulate unauthorized direct DB tamper on v1 snapshot
    const tamperedSnapshot = created.revision.metadataSnapshot.replace("300", "999");
    await db
      .update(powerPlantRevisions)
      .set({ metadataSnapshot: tamperedSnapshot })
      .where(eq(powerPlantRevisions.revisionId, created.revision.revisionId));

    const check = await verifyAuditChain(created.plant.id, db);
    expect(check.isValid).toBe(false);
    expect(check.brokenAtVersion).toBe(1);
  });
});
