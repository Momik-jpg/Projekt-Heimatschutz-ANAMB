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

test("belegtes Publikationsdatum bleibt vor und nach Beginn der Auflage erhalten", () => {
  for (const end of ["05.01.2027", "21.01.2027"]) {
    for (const day of ["05", "07"]) {
      assert.deepEqual(normalizeImportedDates({
        publicationDate: "2026-12-05",
        deadlineDate: "",
        text: `Öffentliche Auflage vom 07.12.2026 bis ${end}`,
        referenceDate: new Date(`2026-12-${day}T12:00:00.000Z`)
      }), { publicationDate: "2026-12-05", deadlineDate: `2027-01-${end.slice(0, 2)}` });
    }
  }
});

test("Auflage über Neujahr übernimmt das fehlende Jahr des Januar-Enddatums korrekt", () => {
  assert.deepEqual(extractPublicationDateRange("Auflage 28.12.2026 – 08.01."), {
    publicationDate: "2026-12-28",
    deadlineDate: "2027-01-08"
  });
  assert.deepEqual(extractPublicationDateRange("Auflage vom 28. Dezember 2026 bis und mit 8. Januar"), {
    publicationDate: "2026-12-28",
    deadlineDate: "2027-01-08"
  });
});

test("widersprüchliche ausdrücklich datierte Auflagen ergeben keinen Zeitraum", () => {
  assert.deepEqual(extractPublicationDateRange("Auflage vom 28. Dezember 2026 bis 8. Januar 2026"), {
    publicationDate: "",
    deadlineDate: ""
  });
});

test("Publikationen kurz nach Zürcher Mitternacht gelten auch auf einem UTC-Runner als heute", () => {
  const originalTimezone = process.env.TZ;
  process.env.TZ = "UTC";
  try {
    for (const [publicationDate, referenceDate] of [
      ["2026-01-15", "2026-01-14T23:10:00Z"],
      ["2026-07-15", "2026-07-14T22:10:00Z"]
    ]) {
      assert.equal(normalizeImportedDates({ publicationDate, referenceDate }).publicationDate, publicationDate);
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test("ausdrücklich bezeichnete Auflage hat Vorrang vor einem Betriebszeitraum", () => {
  const text = "Betriebszeit vom 1. November 2026 bis 31. März 2027. " +
    "Öffentliche Auflage vom 7. Dezember bis und mit 5. Januar 2027.";
  assert.deepEqual(extractPublicationDateRange(text), {
    publicationDate: "2026-12-07", deadlineDate: "2027-01-05"
  });
  for (const referenceDate of ["2026-12-06T10:00:00.000Z", "2026-12-08T10:00:00.000Z"]) {
    assert.deepEqual(normalizeImportedDates({
      publicationDate: "2026-12-05", deadlineDate: "2027-01-05", text, referenceDate
    }), { publicationDate: "2026-12-05", deadlineDate: "2027-01-05" });
  }
});

test("nach einem jahrfreien Beginn bleibt eine beschriftete Auflage auffindbar", () => {
  assert.deepEqual(extractPublicationDateRange(
    "Betriebszeit 1. November - 31. März. Auflagezeitraum: 07.12.2026–05.01.2027."
  ), { publicationDate: "2026-12-07", deadlineDate: "2027-01-05" });
});

test("widersprüchliche Auflagebereiche werden nicht aus dem Text geraten", () => {
  const text = "Auflage vom 7. Dezember 2026 bis 5. Januar 2027. " +
    "Öffentliche Auflage vom 8. Dezember 2026 bis 6. Januar 2027.";
  assert.deepEqual(extractPublicationDateRange(text), { publicationDate: "", deadlineDate: "" });
  assert.deepEqual(normalizeImportedDates({
    publicationDate: "2026-12-05", deadlineDate: "2027-01-05",
    text, referenceDate: new Date("2026-12-08T09:00:00.000Z")
  }), { publicationDate: "2026-12-05", deadlineDate: "2027-01-05" });
});

test("ein späteres unplausibles Publikationsetikett überschreibt kein belegtes Datum", () => {
  for (const text of [
    "Publiziert am 22.12.2026. Auflage vom 07.12.2026 bis 05.01.2027.",
    "Publiziert am 20.12.2026. Einsprachfrist 12.12.2026."
  ]) {
    const deadlineDate = text.includes("Auflage") ? "2027-01-05" : "2026-12-12";
    assert.deepEqual(normalizeImportedDates({
      publicationDate: "2026-12-05", deadlineDate, text,
      referenceDate: new Date(text.includes("Auflage") ? "2026-12-18T12:00:00Z" : "2026-12-22T12:00:00Z")
    }), { publicationDate: "2026-12-05", deadlineDate });
  }
});

test("eine unplausible Textangabe bleibt leer, das deklarierte Datum kann die Fristprüfung weiterhin nutzen", () => {
  const referenceDate = new Date("2026-12-22T12:00:00Z");
  const deadlineDate = "2026-12-12";
  assert.deepEqual(normalizeImportedDates({
    publicationDate: "2026-12-20", deadlineDate, referenceDate
  }), { publicationDate: "2026-12-20", deadlineDate });
  assert.deepEqual(normalizeImportedDates({
    text: "Publikationsdatum: 20.12.2026.", deadlineDate, referenceDate
  }), { publicationDate: "", deadlineDate });
});

test("ein plausibles ausdrücklich publiziertes Datum behält Vorrang vor Importmetadaten", () => {
  assert.deepEqual(normalizeImportedDates({
    publicationDate: "2026-12-06", deadlineDate: "2027-01-05",
    text: "Publikationsdatum: 05.12.2026. Auflage vom 07.12.2026 bis 05.01.2027.",
    referenceDate: new Date("2026-12-10T12:00:00Z")
  }), { publicationDate: "2026-12-05", deadlineDate: "2027-01-05" });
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

test("ein belegter Auflagesatz hat Vorrang vor einer separaten Baustellen-Sperre", () => {
  const restriction = "Baustellen-Zufahrt gesperrt: 10.12.2026 – 15.12.2026.";
  for (const connector of ["bis", "bis am", "bis und mit"]) {
    const notice = `Die Pläne liegen vom 7. Dezember 2026 ${connector} 15. Januar 2027 öffentlich auf.`;
    for (const text of [`${notice} ${restriction}`, `${restriction} ${notice}`]) {
      assert.deepEqual(extractPublicationDateRange(text), {
        publicationDate: "2026-12-07", deadlineDate: "2027-01-15"
      });
      assert.deepEqual(normalizeImportedDates({
        publicationDate: "2026-12-05", deadlineDate: "2027-01-15", text,
        referenceDate: "2026-12-08T12:00:00.000Z"
      }), { publicationDate: "2026-12-05", deadlineDate: "2027-01-15" });
    }
  }
});

test("eine unbeschriftete Datumsspanne ersetzt keine separat gelieferte Frist", () => {
  assert.deepEqual(normalizeImportedDates({
    publicationDate: "2026-12-05",
    deadlineDate: "2027-01-15",
    text: "Baustellen-Zufahrt gesperrt: 10.12.2026 – 15.12.2026.",
    referenceDate: "2026-12-08T12:00:00.000Z"
  }), { publicationDate: "2026-12-05", deadlineDate: "2027-01-15" });
});
