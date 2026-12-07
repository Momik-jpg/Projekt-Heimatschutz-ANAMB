import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../server/db.js";
import { createApplicationsRepository } from "../server/repository/applicationsRepository.js";
import { createNormalizedApplication } from "../server/services/applicationsSyncCandidate.js";

function setup() {
  const db = createDatabase(":memory:", { seedDemoApplications: false });
  return createApplicationsRepository(db);
}

function makeItem({ ref, municipality = "Baden", address = "Hauptstrasse 15", projectType = "Neubau" }) {
  return createNormalizedApplication(
    {
      id: ref,
      sourceReference: ref,
      municipality,
      address,
      coordinates: "2660000,1240000",
      publicationDate: "2026-01-01",
      projectType,
      protectionStatus: "no-hit"
    },
    "https://quelle.example/feed"
  );
}

test("importItems + list + Filter", () => {
  const repo = setup();
  const result = repo.importItems([
    makeItem({ ref: "REF-1", municipality: "Baden", address: "Hauptstrasse 15" }),
    makeItem({ ref: "REF-2", municipality: "Aarau", address: "Bahnhofstrasse 7" })
  ]);
  assert.equal(result.importedCount, 2);

  assert.equal(repo.list().length, 2);
  assert.equal(repo.list({ municipality: "Baden" }).length, 1);
  assert.equal(repo.list({ workflowStatus: "new" }).length, 2);
  assert.ok(repo.list({ search: "Bahnhofstrasse" }).length >= 1);
  assert.equal(repo.list({ municipality: "Zürich" }).length, 0);
});

test("getById / update / updateAssessment", () => {
  const repo = setup();
  repo.importItems([makeItem({ ref: "REF-1" })]);
  const created = repo.list()[0];

  assert.equal(repo.getById(created.id).sourceReference, "REF-1");
  assert.equal(repo.update("nicht-da", {}), null);
  assert.equal(repo.updateAssessment("nicht-da", {}), null);

  const updated = repo.update(created.id, { workflowStatus: "cleared", note: "  geprüft  " });
  assert.equal(updated.workflowStatus, "cleared");
  assert.equal(updated.note, "geprüft");

  const assessed = repo.updateAssessment(created.id, {
    protectionStatus: "protected-zone",
    agisMatch: "Treffer in ISOS-Fläche",
    agisLayers: ["isos"]
  });
  assert.equal(assessed.protectionStatus, "protected-zone");
  assert.deepEqual(assessed.agisLayers, ["isos"]);
});

test("importItems dedupliziert ueber sourceReference", () => {
  const repo = setup();
  repo.importItems([makeItem({ ref: "REF-1", projectType: "Neubau" })]);
  const second = repo.importItems([makeItem({ ref: "REF-1", projectType: "Umbau" })]);
  assert.equal(repo.list().length, 1, "gleiche Referenz -> kein Duplikat");
  assert.equal(second.importedCount, 0);
  assert.ok(second.updatedCount >= 0);
});

test("getDashboard liefert Kennzahlen", () => {
  const repo = setup();
  repo.importItems([makeItem({ ref: "REF-1" }), makeItem({ ref: "REF-2", municipality: "Aarau" })]);
  const dashboard = repo.getDashboard();
  assert.ok(dashboard);
  assert.ok(Array.isArray(dashboard.municipalities));
});

test("Import speichert Publikation und beide Auflageenden getrennt", () => {
  const db = createDatabase(":memory:", { seedDemoApplications: false });
  try {
    const repo = createApplicationsRepository(db);
    const items = [
      { ...makeItem({ ref: "CASE-BUILDING" }), publicationDate: "2026-12-05",
        description: "Öffentliche Auflage vom 07.12.2026 bis 05.01.2027" },
      { ...makeItem({ ref: "CASE-RAILWAY", address: "Bahnhofplatz 1" }), publicationDate: "2026-12-05",
        description: "Öffentliche Auflage vom 07.12.2026 bis 21.01.2027" }
    ];
    repo.importItems(items, "2026-12-05T12:00:00.000Z");

    const results = repo.list().map((row) => [row.sourceReference, row.publicationDate, row.deadlineDate]);
    assert.deepEqual(results.sort(), [
      ["CASE-BUILDING", "2026-12-05", "2027-01-05"],
      ["CASE-RAILWAY", "2026-12-05", "2027-01-21"]
    ]);
  } finally {
    db.close();
  }
});

test("Import behält das belegte Publikationsdatum trotz einer späteren Textangabe", () => {
  const db = createDatabase(":memory:", { seedDemoApplications: false });
  try {
    const repo = createApplicationsRepository(db);
    const item = {
      ...makeItem({ ref: "FICTIONAL-CASE-DATE" }),
      publicationDate: "2026-12-05", deadlineDate: "2026-12-12",
      description: "Publiziert am 20.12.2026."
    };
    repo.importItems([item], "2026-12-22T12:00:00Z");
    const [saved] = repo.list();
    assert.equal(saved.publicationDate, "2026-12-05");
    assert.equal(saved.deadlineDate, "2026-12-12");
    assert.equal(repo.getById(saved.id).sourceEvidence[0].publicationDate, saved.publicationDate);
  } finally {
    db.close();
  }
});


test("behält beim Speichern Publikationsdatum und Auflagefrist getrennt", () => {
  const db = createDatabase(":memory:", { seedDemoApplications: false });
  try {
    const repo = createApplicationsRepository(db);
    repo.importItems([{
      ...makeItem({ ref: "REF-DATES" }),
      publicationDate: "2026-06-02",
      description: "Öffentliche Auflage vom 5. Juni bis 6. Juli 2026"
    }]);
    const [saved] = repo.list();
    assert.equal(saved.publicationDate, "2026-06-02");
    assert.equal(saved.deadlineDate, "2026-07-06");
  } finally {
    db.close();
  }
});
