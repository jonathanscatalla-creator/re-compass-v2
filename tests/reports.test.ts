import { describe, it, expect } from "vitest";
import { createIsolatedDb } from "@/db";
import {
  createFeatureReport,
  getReportByTicketNumber,
  listFeatureReports,
  updateFeatureReportDisposition,
} from "@/services/reportService";

describe("Feature Issue Reports & Admin Dispositions", () => {
  it("supports anonymous submission, ticket lookup without PII, and admin disposition resolution", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const created = await createFeatureReport(
      {
        layerId: "tech_power_plants",
        layerName: "Power Plants & DOE RE Service Contracts",
        featureKey: "plant-001",
        featureTitle: "Burgos Wind Farm",
        featureKind: "power_plant",
        coordinates: [120.6421, 18.5142],
        issueType: "inaccurate_info",
        affectedFields: "Installed Capacity (MW)",
        description: "Installed capacity should be listed as 150 MW following Phase 2 commissioning.",
        evidenceSource: "DOE LoEPP Luzon 2026",
        reporterTier: "tier1_public",
      },
      db
    );

    expect(created.report.ticketNumber).toMatch(/^REC-\d{4}-[0-9A-F]{6}$/);
    expect(created.emailDelivery.requested).toBe(false);
    expect(created.emailDelivery.status).toBe("not_requested");
    expect(created.report.status).toBe("open");
    expect(created.report.hasEmailOnFile).toBe(false);

    // Public lookup works case-insensitively and exposes no email
    const lookedUp = await getReportByTicketNumber(
      created.report.ticketNumber.toLowerCase(),
      db
    );
    expect(lookedUp).not.toBeNull();
    expect(lookedUp?.featureTitle).toBe("Burgos Wind Farm");
    expect(lookedUp?.status).toBe("open");
    expect((lookedUp as unknown as Record<string, unknown>).reporterEmail).toBeUndefined();

    // Admin lists reports and sees 1 open report
    const listed = await listFeatureReports({ status: "open" }, db);
    expect(listed.counts.open).toBe(1);
    expect(listed.items).toHaveLength(1);
    const reportId = listed.items[0].id;

    // Resolving without a disposition is rejected
    await expect(
      updateFeatureReportDisposition(
        reportId,
        { status: "resolved", disposition: "" },
        "j.catalla@forumforthefuture.org",
        db
      )
    ).rejects.toThrow(/disposition/i);

    // Resolving with a disposition updates status, notes, and lookup view
    const resolved = await updateFeatureReportDisposition(
      reportId,
      {
        status: "resolved",
        disposition: "data_corrected",
        resolutionNotes: "Verified against DOE LoEPP and updated installed capacity to 150 MW.",
      },
      "j.catalla@forumforthefuture.org",
      db
    );

    expect(resolved.report.status).toBe("resolved");
    expect(resolved.report.disposition).toBe("data_corrected");
    expect(resolved.report.resolvedBy).toBe("j.catalla@forumforthefuture.org");
    expect(resolved.report.resolvedAt).toBeTruthy();

    const afterResolve = await getReportByTicketNumber(created.report.ticketNumber, db);
    expect(afterResolve?.status).toBe("resolved");
    expect(afterResolve?.disposition).toBe("data_corrected");
    expect(afterResolve?.resolutionNotes).toContain("150 MW");
  });

  it("records optional reporter email for acknowledgement and resolution notifications while validating format", async () => {
    const { db } = await createIsolatedDb(":memory:");

    await expect(
      createFeatureReport(
        {
          featureTitle: "Sample KBA",
          issueType: "missing_info",
          description: "Missing elevation range and provincial breakdown for this KBA.",
          reporterEmail: "not-an-email",
        },
        db
      )
    ).rejects.toThrow(/valid email/i);

    const created = await createFeatureReport(
      {
        layerId: "eco_kba",
        layerName: "Key Biodiversity Areas — 315 Updated KBAs (Feb 2026)",
        featureTitle: "Mt. Kitanglad Range",
        featureKind: "wdpa",
        issueType: "missing_info",
        description: "Missing municipal coverage list for Bukidnon host municipalities.",
        reporterName: "Field Researcher",
        reporterEmail: "researcher@example.org",
      },
      db
    );

    expect(created.emailDelivery.requested).toBe(true);
    expect(["sent", "skipped_no_smtp"]).toContain(created.emailDelivery.status);
    expect(created.report.hasEmailOnFile).toBe(true);

    // Public lookup must still omit the email address
    const publicView = await getReportByTicketNumber(created.report.ticketNumber, db);
    expect(publicView?.hasEmailOnFile).toBe(true);
    expect((publicView as unknown as Record<string, unknown>).reporterEmail).toBeUndefined();

    // Admin sees full email and triggers resolution notification attempt on resolve
    const adminList = await listFeatureReports({}, db);
    expect(adminList.items[0].reporterEmail).toBe("researcher@example.org");

    const updated = await updateFeatureReportDisposition(
      adminList.items[0].id,
      {
        status: "resolved",
        disposition: "data_added",
        resolutionNotes: "Added Bukidnon host municipalities.",
        sendNotificationEmail: true,
      },
      "j.catalla@forumforthefuture.org",
      db
    );
    expect(updated.emailDelivery.attempted).toBe(true);
    expect(["sent", "skipped_no_smtp"]).toContain(updated.emailDelivery.status);
  });
});
