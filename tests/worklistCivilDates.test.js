import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const coreSource = readFileSync(new URL("../public/js/core.js", import.meta.url), "utf8");
const viewsSource = readFileSync(new URL("../public/js/views.js", import.meta.url), "utf8");

function checkInTimeZone(zone, instant, check) {
  const original = process.env.TZ;
  process.env.TZ = zone;
  try {
    class TestDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [instant]));
      }
    }
    const scope = { Date: TestDate };
    vm.runInNewContext(coreSource, scope);
    vm.runInContext(viewsSource, scope);
    check(scope);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

test("ein publiziertes ISO-Datum bleibt im Browser ein Kalendertag", () => {
  checkInTimeZone("America/Los_Angeles", "2026-10-25T12:00:00Z", (ui) => {
    assert.equal(ui.formatDate("2026-10-26"), "26.10.2026");
  });
});

test("ein 25-Stunden-Tag ist trotzdem genau ein Tag bis morgen", () => {
  checkInTimeZone("Europe/Zurich", "2026-10-25T09:00:00Z", (ui) => {
    assert.equal(ui.daysUntil("2026-10-26"), 1);
  });
});

test("heute orientiert sich am Zürcher Kalendertag, auch im UTC-Browser", () => {
  checkInTimeZone("UTC", "2026-07-14T22:15:00Z", (ui) => {
    assert.equal(ui.daysUntil("2026-07-15"), 0);
  });
});

test("ungültige Kalendertage werden nicht stillschweigend umgedeutet", () => {
  checkInTimeZone("UTC", "2026-01-25T12:00:00Z", (ui) => {
    assert.equal(ui.formatDate("2026-02-30"), "-");
    assert.equal(ui.daysUntil("2026-02-30"), Number.POSITIVE_INFINITY);
  });
});

test("das Alter einer Publikation zählt auch über den 23-Stunden-Tag korrekt", () => {
  checkInTimeZone("Europe/Zurich", "2026-03-30T08:00:00Z", (ui) => {
    assert.equal(ui.publicationAgeDays({ publicationDate: "2026-03-29" }), 1);
  });
});

test("das interne Prüfdatum folgt dem angezeigten Zürcher Publikationstag", () => {
  const timestamp = "2026-07-14T22:30:00Z";
  for (const zone of ["America/Los_Angeles", "Europe/Zurich", "Pacific/Auckland"]) {
    checkInTimeZone(zone, "2026-07-29T08:00:00Z", (ui) => {
      const item = { publicationDate: timestamp, workflowStatus: "new" };
      assert.equal(ui.formatDate(item.publicationDate), "15.07.2026");
      assert.equal(ui.objectionDeadline(item), "2026-07-29");
      assert.equal(ui.objectionDeadline({ publicationDate: "2026-07-15" }), "2026-07-29");
      assert.equal(ui.dueMeta(item).txt, "heute fällig");
      assert.equal(ui._isOverdue(item), false);
    });
  }
});

test("ein ungültiger Publikationstag erzeugt kein internes Prüfdatum", () => {
  checkInTimeZone("UTC", "2026-02-28T12:00:00Z", (ui) => {
    const item = { publicationDate: "2026-02-30", workflowStatus: "new" };
    assert.equal(ui.objectionDeadline(item), "");
    assert.equal(ui.dueMeta(item).txt, "Kein internes Prüfdatum");
  });
});
