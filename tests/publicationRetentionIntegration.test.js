import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../server/db.js";
import { createApplicationsRepository } from "../server/repository/applicationsRepository.js";

test("früheres Publikationsdatum archiviert einen belegten Termin nicht vor Ende des Zürcher Stichtags", () => {
  const db = createDatabase(":memory:", { seedDemoApplications: false });
  try {
    const repo = createApplicationsRepository(db);
    repo.importItems([{
      id: "BG-FICTIVE-FUTURE",
      source: "Gemeinde-Webseite",
      sourceReference: "BG-FICTIVE-FUTURE",
      sourceUrl: "https://example.invalid/fiktiv",
      municipality: "Aarau",
      address: "Testweg 1",
      coordinates: "2645000,1249000",
      locationPrecision: "precise",
      publicationDate: "2026-10-25",
      deadlineDate: "2026-12-07",
      deadlineProvenance: "explicit",
      addressProvenance: "official-field",
      projectType: "Umbau",
      description: "Publiziert am 25. Oktober 2026. Öffentliche Auflage vom 1. November bis 7. Dezember 2026.",
      protectionStatus: "no-hit",
      agisMatch: "Kein Schutztreffer",
    }], "2026-12-06T23:30:00Z");

    const saved = repo.getById("BG-FICTIVE-FUTURE");
    assert.equal(saved.publicationDate, "2026-10-25");
    assert.equal(saved.deadlineDate, "2026-12-07");

    assert.equal(repo.archiveExpiredApplications({ referenceDate: new Date("2026-12-06T23:30:00Z") }), 0);
    assert.equal(repo.getById(saved.id).workflowStatus, "new");
    assert.equal(repo.archiveExpiredApplications({ referenceDate: new Date("2026-12-07T23:30:00Z") }), 1);
    assert.equal(repo.getById(saved.id).workflowStatus, "archived");
  } finally {
    db.close();
  }
});
