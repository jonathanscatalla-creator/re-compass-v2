import fs from "fs";
import os from "os";
import path from "path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import type { FeatureCollection, Geometry, Polygon } from "geojson";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "@/db/schema";
import { createIsolatedDb, ensureDatabaseSchema, resolveDbLocation } from "@/db";
import {
  authenticateAdmin,
  claimFirstRunAdmin,
  getAdminAuthStatus,
  verifyAdminToken,
} from "@/lib/auth/adminAuth";
import {
  canExportClupForTier,
  canViewUnmaskedAncestralForTier,
  issueTierSessionToken,
  resolveRequestTier,
  verifyTierSessionToken,
} from "@/lib/auth/tierAuth";
import {
  extractJsonObject,
  parseAuraStructuredResponse,
  reconcileGroundedCitations,
  stripUngroundedInlineCitations,
} from "@/lib/gemini/auraResponse";
import { sanitizeSvg } from "@/lib/gemini/svgSanitizer";
import { isPrivateOrReservedIp, validatePublicFetchUrl } from "@/lib/security/urlValidator";
import { runSpatialScreening, INDICATIVE_GUIDANCE_DISCLAIMER } from "@/lib/spatial/screening";
import {
  resetScreeningOnClear,
  resetScreeningOnLayerSwitch,
} from "@/lib/spatial/workspaceState";
import {
  getLayerGeoJsonForTier,
  loadLayerManifest,
} from "@/services/layerFeatureService";
import { GET as getLayerRoute } from "@/app/api/layers/[layerId]/route";
import { GET as getPlantsRoute } from "@/app/api/plants/route";
import { GET as getPlantHistoryRoute } from "@/app/api/plants/[id]/history/route";
import { POST as postScreenRoute } from "@/app/api/spatial/screen/route";
import { createPlant, listPlantsAsGeoJsonForTier, sanitizePlantRowForTier, updatePlant, verifyAuditChain } from "@/services/plantAuditService";
import { createFeatureReport, getReportByTicketNumber, listFeatureReports, updateFeatureReportDisposition } from "@/services/reportService";
import { INITIAL_SOURCES } from "@/data/sources/manifest";
import type { LoadedGeoJsonMap } from "@/lib/types";

describe("1. Server-Side Access Tier Enforcement & Community Shield Masking", () => {
  it("issues HMAC-signed tier tokens, rejects tampering, and fails closed to tier1_public", async () => {
    const lguToken = issueTierSessionToken("tier2_lgu").token;
    const regToken = issueTierSessionToken("tier3_regulator").token;

    expect(verifyTierSessionToken(lguToken)?.tier).toBe("tier2_lgu");
    expect(verifyTierSessionToken(regToken)?.tier).toBe("tier3_regulator");
    expect(verifyTierSessionToken(null)).toBeNull();
    expect(verifyTierSessionToken(`${lguToken}tampered`)).toBeNull();
    expect(verifyTierSessionToken("invalid.token")).toBeNull();

    // Unauthenticated request fails closed to tier1_public
    const anonReq = new NextRequest("http://localhost:3000/api/layers/ten_cadt");
    expect(await resolveRequestTier(anonReq)).toBe("tier1_public");

    // Forged tier header is ignored and falls back to tier1_public
    const forgedReq = new NextRequest("http://localhost:3000/api/layers/ten_cadt", {
      headers: { "X-Compass-Tier-Token": "forged.sig" },
    });
    expect(await resolveRequestTier(forgedReq)).toBe("tier1_public");

    // Valid LGU & Regulator tokens resolve server-side
    const lguReq = new NextRequest("http://localhost:3000/api/layers/ten_cadt", {
      headers: { "X-Compass-Tier-Token": lguToken },
    });
    expect(await resolveRequestTier(lguReq)).toBe("tier2_lgu");

    const regReq = new NextRequest("http://localhost:3000/api/layers/ten_cadt", {
      headers: { "X-Compass-Tier-Token": regToken },
    });
    expect(await resolveRequestTier(regReq)).toBe("tier3_regulator");

    expect(canExportClupForTier("tier1_public")).toBe(false);
    expect(canExportClupForTier("tier2_lgu")).toBe(true);
    expect(canViewUnmaskedAncestralForTier("tier1_public")).toBe(false);
    expect(canViewUnmaskedAncestralForTier("tier2_lgu")).toBe(false);
    expect(canViewUnmaskedAncestralForTier("tier3_regulator")).toBe(true);
    expect(canViewUnmaskedAncestralForTier("admin")).toBe(true);
  });

  it("masks ten_cadt and customaryTerritory WDPA polygons on Tier 1/2 but returns unmasked on Tier 3", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const cadtTier1 = await getLayerGeoJsonForTier("ten_cadt", "tier1_public", db);
    const cadtTier2 = await getLayerGeoJsonForTier("ten_cadt", "tier2_lgu", db);
    const cadtTier3 = await getLayerGeoJsonForTier("ten_cadt", "tier3_regulator", db);

    expect(cadtTier1.features.length).toBeGreaterThan(0);
    expect(cadtTier1.features.every((f) => f.properties?.maskedByCommunityShield === true)).toBe(true);
    expect(cadtTier1.features.some((f) => "cadtNumber" in (f.properties || {}))).toBe(false);

    expect(cadtTier2.features.every((f) => f.properties?.maskedByCommunityShield === true)).toBe(true);
    expect(cadtTier3.features.some((f) => !f.properties?.maskedByCommunityShield)).toBe(true);

    // Customary WDPA polygons must also be masked on Tier 1 & unmasked on Tier 3
    const wdpaTier1 = await getLayerGeoJsonForTier("eco_wdpa_polygons", "tier1_public", db);
    const wdpaTier3 = await getLayerGeoJsonForTier("eco_wdpa_polygons", "tier3_regulator", db);
    const maskedCustomary = wdpaTier1.features.filter(
      (f) => f.properties?.maskedByCommunityShield === true
    );
    expect(maskedCustomary.length).toBeGreaterThan(0);
    expect(wdpaTier3.features.some((f) => f.properties?.maskedByCommunityShield === true)).toBe(false);
  });

  it("enforces Community Shield headers on GET /api/layers/ten_cadt and gates CLUP JSON export on POST /api/spatial/screen", async () => {
    const layerResAnon = await getLayerRoute(
      new NextRequest("http://localhost:3000/api/layers/ten_cadt"),
      { params: Promise.resolve({ layerId: "ten_cadt" }) }
    );
    expect(layerResAnon.status).toBe(200);
    expect(layerResAnon.headers.get("X-Compass-Access-Tier")).toBe("tier1_public");
    expect(layerResAnon.headers.get("X-Compass-Community-Shield")).toBe("1km-grid");
    const layerJson = (await layerResAnon.json()) as FeatureCollection<Geometry>;
    expect(layerJson.features.every((f) => f.properties?.maskedByCommunityShield === true)).toBe(true);

    const siargaoPoly: Polygon = {
      type: "Polygon",
      coordinates: [[[126.01, 9.85], [126.04, 9.85], [126.04, 9.82], [126.01, 9.82], [126.01, 9.85]]],
    };

    // Tier 1 cannot export CLUP JSON (HTTP 403)
    const blockedExportRes = await postScreenRoute(
      new NextRequest("http://localhost:3000/api/spatial/screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geometry: siargaoPoly, exportClup: true }),
      })
    );
    expect(blockedExportRes.status).toBe(403);

    // Tier 2 LGU can export CLUP JSON, while Community Shield stays 1km-grid
    const lguToken = issueTierSessionToken("tier2_lgu").token;
    const lguExportRes = await postScreenRoute(
      new NextRequest("http://localhost:3000/api/spatial/screen", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Compass-Tier-Token": lguToken,
        },
        body: JSON.stringify({ geometry: siargaoPoly, exportClup: true }),
      })
    );
    expect(lguExportRes.status).toBe(200);
    expect(lguExportRes.headers.get("X-Compass-Access-Tier")).toBe("tier2_lgu");
    expect(lguExportRes.headers.get("X-Compass-Community-Shield")).toBe("1km-grid");
    const lguPayload = (await lguExportRes.json()) as {
      exportAllowed: boolean;
      unmaskedAncestralActive: boolean;
      exportPayload?: { verdict: string; provenanceDisclaimer?: string };
    };
    expect(lguPayload.exportAllowed).toBe(true);
    expect(lguPayload.unmaskedAncestralActive).toBe(false);
    expect(lguPayload.exportPayload?.verdict).toBe("NO-GO");
    expect(lguPayload.exportPayload?.provenanceDisclaimer).toContain("Indicative Upstream Decision Support");
  });
});

describe("2. Data Provenance & Indicative Guidance Attribution", () => {
  it("tags screening findings explicitly with official vs. simulated provenance and indicative disclaimer", async () => {
    const manifest = loadLayerManifest();
    const loaded: LoadedGeoJsonMap = {};
    const layersDir = path.resolve(process.cwd(), "public/data/layers");
    for (const cat of manifest.categories) {
      for (const l of cat.layers) {
        const p = path.join(layersDir, l.file);
        if (fs.existsSync(p)) {
          loaded[l.id] = JSON.parse(fs.readFileSync(p, "utf8")) as FeatureCollection<Geometry>;
        }
      }
    }

    const siargaoPoly: Polygon = {
      type: "Polygon",
      coordinates: [[[126.01, 9.85], [126.04, 9.85], [126.04, 9.82], [126.01, 9.82], [126.01, 9.85]]],
    };

    const result = runSpatialScreening(siargaoPoly, manifest, loaded, "tier1_public");
    expect(result.provenanceDisclaimer).toBe(INDICATIVE_GUIDANCE_DISCLAIMER);

    const kbaOrNipas = result.findings.find(
      (f) => f.layerId === "eco_nipas" || f.layerId === "eco_kba" || f.layerId === "eco_wdpa_polygons"
    );
    expect(kbaOrNipas?.provenance).toBe("official");
    expect(kbaOrNipas?.isSimulated).toBe(false);

    const cadt = result.findings.find((f) => f.layerId === "ten_cadt");
    expect(cadt?.provenance).toBe("simulated");
    expect(cadt?.isSimulated).toBe(true);
    expect(cadt?.layerName).toContain("(Sim)");
    expect(cadt?.sourceAttribution).toContain("Simulated");
  });
});

describe("3. AI Resilience, Strict Grounded Citations, SVG Sanitization & URL Validation", () => {
  it("strips ungrounded inline [N] citations and reconciles only checked sources", () => {
    const activeSources = INITIAL_SOURCES.slice(0, 2);
    const cleaned = stripUngroundedInlineCitations(
      "See RA 9513 [1], fake ref [99], zero [0], and RA 11038 [2].",
      activeSources.length
    );
    expect(cleaned).toBe("See RA 9513 [1], fake ref, zero, and RA 11038 [2].");

    const { answerMarkdown, citations } = reconcileGroundedCitations(
      [
        { index: 1, sourceId: activeSources[0].id, excerpt: "RE incentives" },
        { index: 99, sourceId: "hallucinated-id", shortCode: "FAKE", excerpt: "Invalid" },
      ],
      "Grounded [1] vs hallucinated [7].",
      activeSources
    );
    expect(answerMarkdown).toBe("Grounded [1] vs hallucinated.");
    expect(citations).toHaveLength(1);
    expect(citations[0].sourceId).toBe(activeSources[0].id);

    const rawWrapped =
      'Here is JSON:\n```json\n{"visualSummary":{"verdictLabel":"Conditional","verdictTone":"conditional","localEcologicalReality":"Ok","practicalNextStep":"Consult"},"multiFrameworkSynthesis":false,"frameworksReferenced":["' +
      activeSources[0].shortCode +
      '","FAKE-CODE"],"answerMarkdown":"Check [1] not [42].","citations":[{"index":1,"sourceId":"' +
      activeSources[0].id +
      '","sourceTitle":"T","shortCode":"' +
      activeSources[0].shortCode +
      '","excerpt":"E"}]}\n```';
    const extracted = extractJsonObject(rawWrapped);
    expect(extracted.startsWith("{")).toBe(true);

    const parsed = parseAuraStructuredResponse(rawWrapped, activeSources);
    expect(parsed.answerMarkdown).toBe("Check [1] not.");
    expect(parsed.frameworksReferenced).toEqual([activeSources[0].shortCode]);
    expect(parsed.citations).toHaveLength(1);
  });

  it("strictly sanitizes Studio SVG output while preserving valid vector graphics", () => {
    const maliciousSvg = `
      <svg viewBox="0 0 400 200" onload="alert(1)">
        <defs><marker id="arrow"><path d="M0,0 L10,5 L0,10 Z" /></marker></defs>
        <script>fetch('https://evil.test')</script>
        <foreignObject><iframe src="https://evil.test"></iframe></foreignObject>
        <rect x="10" y="10" width="120" height="40" onclick="alert(2)" style="background:expression(alert(3)); fill:#015193;" />
        <a href="javascript:alert(4)"><text x="20" y="35">Click</text></a>
        <path d="M130,30 L200,30" marker-end="url(#arrow)" />
        <use href="#arrow" />
        <animate attributeName="href" to="javascript:alert(5)" />
      </svg>
    `;

    const safe = sanitizeSvg(maliciousSvg);
    expect(safe).toBeDefined();
    expect(safe).not.toMatch(/<script/i);
    expect(safe).not.toMatch(/<foreignObject/i);
    expect(safe).not.toMatch(/<iframe/i);
    expect(safe).not.toMatch(/onload=/i);
    expect(safe).not.toMatch(/onclick=/i);
    expect(safe).not.toMatch(/javascript:/i);
    expect(safe).not.toMatch(/expression\(/i);
    expect(safe).not.toMatch(/<animate/i);
    // Safe local fragment references must survive
    expect(safe).toContain('href="#arrow"');
    expect(safe).toContain("<rect");
  });

  it("blocks private, loopback, link-local metadata, and invalid URL schemes", async () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.5.4")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fd00::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);

    expect((await validatePublicFetchUrl("file:///etc/passwd", { skipDns: true })).ok).toBe(false);
    expect((await validatePublicFetchUrl("http://localhost:3000/api", { skipDns: true })).ok).toBe(false);
    expect((await validatePublicFetchUrl("http://169.254.169.254/latest/meta-data", { skipDns: true })).ok).toBe(false);
    expect((await validatePublicFetchUrl("https://user:pass@doe.gov.ph/doc.pdf", { skipDns: true })).ok).toBe(false);
    expect((await validatePublicFetchUrl("https://www.doe.gov.ph/laws/ra-9513", { skipDns: true })).ok).toBe(true);
  });
});

describe("4. Persistent SQLite Schema & Cross-Restart Admin Session Integrity", () => {
  it("persists admin_credentials and admin_sessions across DB client restarts", async () => {
    const prevEnvPass = process.env.ADMIN_PASSCODE;
    const prevEnvEmail = process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSCODE;
    delete process.env.ADMIN_EMAIL;

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "re-compass-persist-"));
    const dbPath = path.join(tmpDir, "test.db").replace(/\\/g, "/");
    const dbUrl = `file:${dbPath}`;

    try {
      // Phase 1: Claim admin & authenticate, then close client
      const c1 = createClient({ url: dbUrl });
      await ensureDatabaseSchema(c1);
      const db1 = drizzle(c1, { schema });

      const claimed = await claimFirstRunAdmin(
        "j.catalla@forumforthefuture.org",
        "RestartSafePass123!",
        db1
      );
      expect(claimed.token).toBeTruthy();
      c1.close();

      // Phase 2: Reopen brand-new client/drizzle instance against the same file
      const c2 = createClient({ url: dbUrl });
      await ensureDatabaseSchema(c2);
      const db2 = drizzle(c2, { schema });

      const status = await getAdminAuthStatus(db2);
      expect(status.mode).toBe("claimed");

      const verifiedAfterRestart = await verifyAdminToken(claimed.token, db2);
      expect(verifiedAfterRestart?.email).toBe("j.catalla@forumforthefuture.org");

      const reauth = await authenticateAdmin(
        "j.catalla@forumforthefuture.org",
        "RestartSafePass123!",
        db2
      );
      expect(reauth.token).toBeTruthy();
      c2.close();

      const loc = resolveDbLocation();
      expect(loc.url).toBeTruthy();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      if (prevEnvPass !== undefined) process.env.ADMIN_PASSCODE = prevEnvPass;
      if (prevEnvEmail !== undefined) process.env.ADMIN_EMAIL = prevEnvEmail;
    }
  });
});

describe("5. Cross-Workspace Screening Reset & Edge-Case State Sync", () => {
  it("resets drawn screening and active notebook attachment predictably on clear and layer toggle", () => {
    const sampleScreening = {
      id: "scr-1",
      createdAt: new Date().toISOString(),
      geometry: {
        type: "Polygon" as const,
        coordinates: [[[126.01, 9.85], [126.04, 9.85], [126.04, 9.82], [126.01, 9.82], [126.01, 9.85]]],
      },
      geometryType: "Polygon" as const,
      areaHa: 420,
      centroid: [126.02, 9.84] as [number, number],
      verdict: "NO-GO" as const,
      findings: [],
      summaryHeadline: "Indicative NO-GO",
      summaryText: "Sample",
    };
    const otherScreening = { ...sampleScreening, id: "scr-2" };

    // Clearing matching screening clears Horizon UI and flags Notebook screening for clear
    const clearedMatching = resetScreeningOnClear(sampleScreening, sampleScreening);
    expect(clearedMatching.nextUi.drawMode).toBe("none");
    expect(clearedMatching.nextUi.draftVertices).toEqual([]);
    expect(clearedMatching.nextUi.screeningResult).toBeNull();
    expect(clearedMatching.shouldClearNotebookScreening).toBe(true);

    // Clearing a different draft preserves an unrelated attached Notebook screening
    const clearedDifferent = resetScreeningOnClear(sampleScreening, otherScreening);
    expect(clearedDifferent.nextUi.screeningResult).toBeNull();
    expect(clearedDifferent.shouldClearNotebookScreening).toBe(false);

    // Switching layers resets active draw mode/draft/screening state cleanly
    const switchedActive = resetScreeningOnLayerSwitch({
      drawMode: "polygon",
      draftVertices: [[126.01, 9.85], [126.04, 9.85]],
      screeningResult: sampleScreening,
    });
    expect(switchedActive.drawMode).toBe("none");
    expect(switchedActive.draftVertices).toEqual([]);
    expect(switchedActive.screeningResult).toBeNull();

    // Switching layers when already idle returns the exact idle state reference
    const idleState = { drawMode: "none" as const, draftVertices: [], screeningResult: null };
    expect(resetScreeningOnLayerSwitch(idleState)).toBe(idleState);
  });

  it("enforces server-side tier masking on sensitive plant records and completes report -> lookup -> admin resolution -> SHA-256 verification", async () => {
    const { db } = await createIsolatedDb(":memory:");

    const created = await createPlant(
      {
        name: "Customary Community Microgrid",
        technologyType: "Solar",
        capacityMw: 5.5,
        status: "Proposed",
        latitude: 9.8432,
        longitude: 126.0247,
        province: "Surigao del Norte",
        permitting: "Customary Territory — Sensitive Coordinates",
      },
      "j.catalla@forumforthefuture.org",
      "Initial test entry",
      db
    );

    const maskedRow = sanitizePlantRowForTier(created.plant, "tier1_public");
    const unmaskedRow = sanitizePlantRowForTier(created.plant, "tier3_regulator");
    expect(maskedRow.latitude).not.toBe(created.plant.latitude);
    expect(maskedRow.coordinateSource).toContain("Community Shield");
    expect(unmaskedRow.latitude).toBe(created.plant.latitude);

    const tier1Geo = await listPlantsAsGeoJsonForTier("tier1_public", db);
    const tier1Feat = tier1Geo.features.find((f) => f.properties?.id === created.plant.id);
    expect(tier1Feat?.properties?.maskedByCommunityShield).toBe(true);

    const plantsRes = await getPlantsRoute(new NextRequest("http://localhost:3000/api/plants"));
    expect(plantsRes.status).toBe(200);
    expect(plantsRes.headers.get("X-Compass-Access-Tier")).toBe("tier1_public");
    const plantsFc = (await plantsRes.json()) as FeatureCollection<Geometry>;
    const firstPlantId = String(plantsFc.features[0]?.properties?.id || "");
    expect(firstPlantId).toBeTruthy();

    const historyRes = await getPlantHistoryRoute(
      new NextRequest(`http://localhost:3000/api/plants/${firstPlantId}/history`),
      { params: Promise.resolve({ id: firstPlantId }) }
    );
    expect(historyRes.status).toBe(200);
    expect(historyRes.headers.get("X-Compass-Access-Tier")).toBe("tier1_public");

    // End-to-end report -> lookup -> admin triage -> lookup -> SHA-256 verification
    const submitted = await createFeatureReport(
      {
        layerId: "tech_power_plants",
        layerName: "Power Plants Inventory",
        featureKey: created.plant.id,
        featureTitle: created.plant.name,
        featureKind: "power_plant",
        coordinates: [created.plant.longitude, created.plant.latitude],
        issueType: "inaccurate_info",
        affectedFields: "capacityMw",
        description: "Updated capacity rating from verified feeder metering is 6.0 MW.",
        reporterTier: "tier2_lgu",
      },
      db
    );
    expect(submitted.report.ticketNumber).toMatch(/^REC-\d{4}-[A-Z0-9]+$/);

    const beforeLookup = await getReportByTicketNumber(submitted.report.ticketNumber, db);
    expect(beforeLookup?.status).toBe("open");

    const listed = await listFeatureReports({ status: "open" }, db);
    const reportId = listed.items[0]?.id;
    expect(reportId).toBeTruthy();

    await updatePlant(
      created.plant.id,
      { capacityMw: 6.0 },
      "j.catalla@forumforthefuture.org",
      `Resolved ticket ${submitted.report.ticketNumber}`,
      db
    );

    await updateFeatureReportDisposition(
      reportId,
      {
        status: "resolved",
        disposition: "data_corrected",
        resolutionNotes: "Verified capacity rating and recorded revision.",
        sendNotificationEmail: false,
      },
      "j.catalla@forumforthefuture.org",
      db
    );

    const afterLookup = await getReportByTicketNumber(submitted.report.ticketNumber, db);
    expect(afterLookup?.status).toBe("resolved");
    expect(afterLookup?.disposition).toBe("data_corrected");
    expect(afterLookup?.resolutionNotes).toContain("Verified capacity rating");

    const verification = await verifyAuditChain(created.plant.id, db);
    expect(verification.isValid).toBe(true);
    expect(verification.totalRevisions).toBe(2);
  });
});
