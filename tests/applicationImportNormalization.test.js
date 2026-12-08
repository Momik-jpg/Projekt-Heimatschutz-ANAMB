import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanImportedAddress,
  extractPublicationDateRange,
  normalizeImportedDates,
  stripMarkupTags
} from "../server/domain/applicationImportNormalization.js";

test("liest Datumsbereiche, wenn nur das Enddatum ein Jahr enthält", () => {
  assert.deepEqual(
    extractPublicationDateRange("Das Baugesuch liegt vom 5. Juni bis 6. Juli 2026 öffentlich auf."),
    { publicationDate: "2026-06-05", deadlineDate: "2026-07-06" }
  );
  assert.deepEqual(
    extractPublicationDateRange("Öffentliche Auflage 22.05. - 22.06.2026"),
    { publicationDate: "2026-05-22", deadlineDate: "2026-06-22" }
  );
});

test("übernimmt den Datumsbereich und weist unplausible zukünftige Publikationen nicht als Fakt aus", () => {
  assert.deepEqual(
    normalizeImportedDates({
      publicationDate: "2026-07-06",
      deadlineDate: "2026-07-06",
      text: "Auflage vom 5. Juni bis 6. Juli 2026",
      referenceDate: new Date("2026-06-20T12:00:00.000Z")
    }),
    { publicationDate: "2026-06-05", deadlineDate: "2026-07-06" }
  );
  assert.deepEqual(
    normalizeImportedDates({
      publicationDate: "2026-07-03",
      deadlineDate: "2026-07-03",
      text: "Einsprachfrist bis 03.07.2026",
      referenceDate: new Date("2026-06-20T12:00:00.000Z")
    }),
    { publicationDate: "", deadlineDate: "2026-07-03" }
  );
});

test("entfernt importierte HTML- und Seitentextreste aus Adressen", () => {
  assert.equal(
    cleanImportedAddress('Bahnhofstrasse 5/7 box box-large box-mainbox" data-index="68" data-detailurl="/fall"'),
    "Bahnhofstrasse 5/7"
  );
  assert.equal(
    cleanImportedAddress("Dorfstrasse 24 Gegen das obenstehende Baugesuch kann Einsprache erhoben werden."),
    "Dorfstrasse 24"
  );
  assert.equal(cleanImportedAddress("<strong>Steigstrasse 28</strong>"), "Steigstrasse 28");
  assert.equal(stripMarkupTags("vor <b>fett</b> nach"), "vor  fett  nach");
});

test("extractPublicationDateRange: kein Treffer, kein Jahr, Jahreswechsel", () => {
  assert.deepEqual(extractPublicationDateRange("kein datum hier"), { publicationDate: "", deadlineDate: "" });
  assert.deepEqual(extractPublicationDateRange("vom 5. Juni bis 6. Juli"), { publicationDate: "", deadlineDate: "" });
  // Dezember -> Januar: Publikation faellt ins Vorjahr.
  assert.deepEqual(extractPublicationDateRange("Auflage vom 28. Dezember bis 5. Januar 2026"), {
    publicationDate: "2025-12-28",
    deadlineDate: "2026-01-05"
  });
});

test("Datumsbereiche werden ausserhalb von Dezember–Januar nicht ins Vorjahr verschoben", () => {
  for (const text of [
    "Öffentliche Auflage vom 22. Oktober bis 15. Oktober 2026",
    "Auflagezeitraum: 22.10. – 15.10.2026",
    "Öffentliche Auflage vom 15. September bis 2. August 2026",
    "Auflage vom 7. Dezember 2026 bis 5. Januar 2026"
  ]) {
    assert.deepEqual(extractPublicationDateRange(text), { publicationDate: "", deadlineDate: "" });
    assert.deepEqual(normalizeImportedDates({
      publicationDate: "2026-10-12",
      deadlineDate: "2026-11-10",
      text,
      referenceDate: new Date("2026-10-25T10:00:00Z")
    }), { publicationDate: "2026-10-12", deadlineDate: "2026-11-10" });
  }
});

test("der Dezember–Januar-Wechsel bleibt mit einer bekannten Jahreszahl lesbar", () => {
  for (const text of [
    "Auflage vom 28. Dezember 2026 bis 5. Januar",
    "Auflage vom 28. Dezember bis 5. Januar 2027",
    "Auflage vom 28. Dezember 2026 bis 5. Januar 2027"
  ]) {
    assert.deepEqual(extractPublicationDateRange(text), {
      publicationDate: "2026-12-28", deadlineDate: "2027-01-05"
    });
  }
});

test("cleanImportedAddress: Entities, alternative Abbruchphrase, Trailing-Zeichen", () => {
  assert.equal(cleanImportedAddress("Hauptstrasse 5 &amp; Co &nbsp; Anbau"), "Hauptstrasse 5 & Co Anbau");
  assert.equal(cleanImportedAddress("Seestrasse 9 Einsprachen sind schriftlich einzureichen"), "Seestrasse 9");
  assert.equal(cleanImportedAddress("Bergweg 3 ,;:"), "Bergweg 3");
});

test("hält das Publikationsdatum getrennt vom Beginn der Auflage", () => {
  const referenceDate = new Date("2026-06-20T12:00:00Z");
  const range = "Öffentliche Auflage vom 5. Juni bis 6. Juli 2026";
  assert.deepEqual(
    normalizeImportedDates({ publicationDate: "2026-06-02", text: range, referenceDate }),
    { publicationDate: "2026-06-02", deadlineDate: "2026-07-06" }
  );
  assert.deepEqual(
    normalizeImportedDates({ publicationDate: "2026-06-05", text: `Publiziert am 2. Juni 2026. ${range}`, referenceDate }),
    { publicationDate: "2026-06-02", deadlineDate: "2026-07-06" }
  );
  assert.deepEqual(
    normalizeImportedDates({ text: `Publikationsdatum: 2026-06-25. ${range}`, referenceDate }),
    { publicationDate: "2026-06-05", deadlineDate: "2026-07-06" }
  );
});
