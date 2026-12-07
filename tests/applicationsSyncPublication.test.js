import test from "node:test";
import assert from "node:assert/strict";
import {
  projectTypeSpecificity,
  cleanProjectFilePathText,
  normalizeImportedProjectType,
  extractPublicationDateFromText,
  extractDeadlineDateFromText,
  extractProjectTypeFromText,
  extractPagePublicationDefaults
} from "../server/services/applicationsSyncPublication.js";

test("projectTypeSpecificity", () => {
  assert.equal(projectTypeSpecificity(""), 0);
  assert.equal(projectTypeSpecificity("Nicht importieren"), 0);
  assert.equal(projectTypeSpecificity("Baugesuch"), 1);
  assert.equal(projectTypeSpecificity("Neubau Halle"), 2);
});

test("cleanProjectFilePathText", () => {
  assert.equal(cleanProjectFilePathText("Neubau Halle"), "Neubau Halle");
  const cleaned = cleanProjectFilePathText("plan.pdf Bauprojekt Neubau Halle");
  assert.match(cleaned, /Neubau Halle/);
  assert.ok(!/plan\.pdf/i.test(cleaned));
});

test("normalizeImportedProjectType", () => {
  assert.equal(normalizeImportedProjectType(""), "");
  assert.equal(normalizeImportedProjectType("", "https://x.aarau.ch/d/bg-2026-1"), "Baugesuch");
  assert.equal(normalizeImportedProjectType("x".repeat(150)), "");
  assert.equal(normalizeImportedProjectType("Bauherrschaft Muster AG"), "");
  assert.equal(normalizeImportedProjectType("Neubau Einfamilienhaus"), "Neubau Einfamilienhaus");
});

test("extractPublicationDateFromText", () => {
  assert.equal(extractPublicationDateFromText("Publiziert am 01.02.2026"), "2026-02-01");
  assert.equal(extractPublicationDateFromText("Stand 2026-02-01 aktuell"), "2026-02-01");
  assert.equal(extractPublicationDateFromText("kein datum hier"), "");
});

test("extractDeadlineDateFromText", () => {
  assert.equal(extractDeadlineDateFromText("Einsprachefrist bis 03.03.2026"), "2026-03-03");
  assert.equal(extractDeadlineDateFromText("ohne frist"), "");
});

test("extractProjectTypeFromText", () => {
  assert.match(extractProjectTypeFromText("Bauvorhaben: Neubau Mehrfamilienhaus Bauherr: Muster"), /Neubau Mehrfamilienhaus/);
  assert.equal(extractProjectTypeFromText("Erteilte Baubewilligungen der Gemeinde"), "Nicht importieren");
  assert.equal(extractProjectTypeFromText("beliebiger text", ""), "Baugesuch");
});

test("extractPagePublicationDefaults", () => {
  assert.deepEqual(extractPagePublicationDefaults("Öffentliche Auflage vom 01.02.2026 bis 03.03.2026"), {
    publicationDate: "2026-02-01",
    deadlineDate: "2026-03-03"
  });
  assert.deepEqual(extractPagePublicationDefaults("Stand 2026-02-01"), {
    publicationDate: "2026-02-01",
    deadlineDate: ""
  });
  assert.deepEqual(extractPagePublicationDefaults("nichts"), { publicationDate: "", deadlineDate: "" });
});

test("explizite Publikation bleibt unabhängig vom Zeitraum der öffentlichen Auflage", () => {
  for (const end of ["5. Januar 2027", "21. Januar 2027"]) {
    const text = `Publiziert am 5. Dezember 2026. Öffentliche Auflage vom 7. Dezember 2026 bis ${end}.`;
    assert.equal(extractPublicationDateFromText(text), "2026-12-05");
    assert.equal(extractDeadlineDateFromText(text), end.startsWith("5") ? "2027-01-05" : "2027-01-21");
    assert.equal(extractPagePublicationDefaults(text).publicationDate, "2026-12-05");
  }
});

test("explizites Publikationsdatum im Seitenkopf funktioniert auch ohne Auflagebereich", () => {
  assert.deepEqual(extractPagePublicationDefaults("Veröffentlicht am 2026-12-05"), {
    publicationDate: "2026-12-05", deadlineDate: ""
  });
});


test("explizite Publikation vor Auflage bleibt auch im Quelltext separat", () => {
  const range = "Öffentliche Auflage vom 05.06.2026 bis 06.07.2026";
  for (const label of [
    "Publiziert am 02.06.2026",
    "Publikationsdatum: 2026-06-02",
    "Veröffentlicht am 2. Juni 2026"
  ]) {
    const text = `${range}. ${label}`;
    assert.equal(extractPublicationDateFromText(text), "2026-06-02");
    assert.equal(extractDeadlineDateFromText(text), "2026-07-06");
    assert.deepEqual(extractPagePublicationDefaults(text), {
      publicationDate: "2026-06-02", deadlineDate: "2026-07-06"
    });
  }
  assert.equal(extractPublicationDateFromText(`Publiziert am 31.02.2026. ${range}`), "2026-06-05");
});

test("der Seitenkopf trennt den Auflagesatz von Sperrdaten und der Publikation", () => {
  const text = "Publiziert am 5. Dezember 2026. Baustellen-Zufahrt gesperrt: 10.12.2026 – 15.12.2026. " +
    "Die Pläne liegen vom Montag, 7. Dezember 2026 bis am Freitag, 15. Januar 2027 während der Öffnungszeiten öffentlich auf.";
  assert.equal(extractDeadlineDateFromText(text), "2027-01-15");
  assert.deepEqual(extractPagePublicationDefaults(text), {
    publicationDate: "2026-12-05", deadlineDate: "2027-01-15"
  });
});

test("widersprüchliche Auflageangaben werden nicht mit der ersten bis-Angabe aufgelöst", () => {
  const text = "Publiziert am 5. Dezember 2026. Öffentliche Auflage vom 7. Dezember 2026 bis 15. Januar 2027. " +
    "Die Pläne liegen vom 8. Dezember 2026 bis am 20. Januar 2027 öffentlich auf.";
  assert.equal(extractPublicationDateFromText(text), "2026-12-05");
  assert.equal(extractDeadlineDateFromText(text), "");
  assert.deepEqual(extractPagePublicationDefaults(text), {
    publicationDate: "2026-12-05", deadlineDate: ""
  });
});

test("eine ausdrücklich bezeichnete Einsprachfrist schlägt einen sachfremden Datumsbereich", () => {
  const notice = "Publiziert am 5. Dezember 2026. Baustellen-Zufahrt gesperrt: 10.12.2026 – 15.12.2026. " +
    "Einsprachefrist bis am 15. Januar 2027.";
  assert.equal(extractDeadlineDateFromText(notice), "2027-01-15");
  assert.deepEqual(extractPagePublicationDefaults(notice), {
    publicationDate: "2026-12-05", deadlineDate: "2027-01-15"
  });
});

test("widersprüchlich beschriftete Einzelfristen werden nicht geraten", () => {
  const notice = "Publiziert am 5. Dezember 2026. Fristende: 15.01.2027. Einsprachefrist: 20.01.2027.";
  assert.equal(extractDeadlineDateFromText(notice), "");
  assert.deepEqual(extractPagePublicationDefaults(notice), {
    publicationDate: "2026-12-05", deadlineDate: ""
  });
});
