import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const core = vm.createContext({});
vm.runInContext(readFileSync(new URL("../public/js/core.js", import.meta.url), "utf8"), core);
const viewsSource = readFileSync(new URL("../public/js/views.js", import.meta.url), "utf8");

function runWorklist({ items, search = "", sortKey = "publicationDate", sortDir = 1, municipality = "" }) {
  const context = vm.createContext({
    state: {
      items,
      activeTab: "all",
      selectedRegions: new Set(),
      filters: { search, municipality, protection: "", workflow: "" },
      sortKey,
      sortDir
    },
    normalizeText: core.normalizeText,
    daysUntil: () => 0,
    objectionDeadline: () => "2026-12-18"
  });
  vm.runInContext(viewsSource, context);
  return [...vm.runInContext("visibleItems().map(({ id }) => id)", context)];
}

const cases = [
  { id: "demo-1", municipality: "Würenlos", address: "Mühlestrasse 12", projectType: "Umbau" },
  { id: "demo-2", municipality: "Baden", address: "Mühlestrasse 12", projectType: "Umbau" },
  { id: "demo-3", municipality: "Würenlos", address: "Mühlestrasse 17", projectType: "Neubau" }
];

test("finds all terms across address and municipality, regardless of order or accents", () => {
  for (const search of ["  WURENLOS\t12  ", "12 Würenlos", "Wure\u0308nlos 12", "Würenlos Mühlestrasse 12"]) {
    assert.deepEqual(runWorklist({ items: cases, search }), ["demo-1"], search);
  }
  assert.deepEqual(runWorklist({ items: cases, search: "Baden 17" }), []);
});

test("accepts German umlaut substitutions without rewriting ordinary letter pairs", () => {
  for (const search of ["12 Wuerenlos", "Würenlos Muehlestraße 12", "WURENLOS MUEHLE 12"]) {
    assert.deepEqual(runWorklist({ items: cases, search }), ["demo-1"], search);
  }
  const transcription = [
    { id: "demo-4", municipality: "Moeriken-Wildegg", address: "Bauerweg 5" }
  ];
  assert.deepEqual(runWorklist({ items: transcription, search: "Möriken Bauerweg" }), ["demo-4"]);
  assert.deepEqual(runWorklist({ items: transcription, search: "Baurweg" }), []);
});

test("empty search lists every case and structured filters still restrict matches", () => {
  assert.deepEqual(runWorklist({ items: cases, search: "  " }), ["demo-1", "demo-2", "demo-3"]);
  assert.deepEqual(runWorklist({ items: cases, search: "MUHLE 12", municipality: "Baden" }), ["demo-2"]);
});

test("Swiss municipality sorting treats an umlaut as a letter, not as punctuation after Z", () => {
  const items = [
    { id: "demo-1", municipality: "Zofingen" },
    { id: "demo-2", municipality: "Möriken-Wildegg" },
    { id: "demo-3", municipality: "Mellingen" },
    { id: "demo-4", municipality: "Murgenthal" }
  ];
  assert.deepEqual(runWorklist({ items, sortKey: "municipality" }), ["demo-3", "demo-2", "demo-4", "demo-1"]);
  assert.deepEqual(runWorklist({ items, sortKey: "municipality", sortDir: -1 }), ["demo-1", "demo-4", "demo-2", "demo-3"]);
});

test("house numbers match the whole digit run and keep suffixes distinct", () => {
  const items = [
    { id: "demo-a", municipality: "Würenlos", address: "Mühlestrasse 12" },
    { id: "demo-b", municipality: "Würenlos", address: "Mühlestrasse 12a" },
    { id: "demo-c", municipality: "Würenlos", address: "Mühlestrasse 112a" },
    { id: "demo-d", municipality: "Würenlos", address: "Mühlestrasse 120" }
  ];
  assert.deepEqual(runWorklist({ items, search: "Würenlos 12" }), ["demo-a", "demo-b"]);
  assert.deepEqual(runWorklist({ items, search: "Mühlestrasse 12A" }), ["demo-b"]);
  assert.deepEqual(runWorklist({ items, search: "112a" }), ["demo-c"]);
});

test("parcel lookup finds every exact recorded plot without confusing street numbers", () => {
  const items = [
    { id: "test-a", municipality: "Baden", address: "Ahornweg 17", parcel: "7631, 8437" },
    { id: "test-b", municipality: "Würenlos", address: "Buchenweg 29", parcel: "7631" },
    { id: "test-c", municipality: "Baden", address: "Testweg 7631", parcel: "17631" },
    { id: "test-d", municipality: "Baden", address: "Feldweg 10", parcel: "7631a" },
    { id: "test-e", municipality: "Baden", address: "Blumenweg 12", description: "Parzelle 7631 erwähnt" }
  ];
  assert.deepEqual(runWorklist({ items, search: "Parzelle 7631" }), ["test-a", "test-b"]);
  assert.deepEqual(runWorklist({ items, search: "Baden Parzelle: 8437" }), ["test-a"]);
  assert.deepEqual(runWorklist({ items, search: "PARZELLE 7631A" }), ["test-d"]);
  assert.deepEqual(runWorklist({ items, search: "Parzelle 17631" }), ["test-c"]);
  assert.deepEqual(runWorklist({ items, search: "Testweg 7631" }), ["test-c"]);
  assert.deepEqual(runWorklist({ items, search: "Parzelle:7631" }), ["test-a", "test-b"]);
  assert.deepEqual(runWorklist({ items, search: "Baden Parzelle:7631, 8437" }), ["test-a"]);
  assert.deepEqual(runWorklist({ items, search: "PARZELLE : 8437,7631 Baden" }), ["test-a"]);
  assert.deepEqual(runWorklist({ items, search: "Parzelle:7631a" }), ["test-d"]);
  assert.deepEqual(runWorklist({ items, search: "Parzelle:7631, 17631" }), []);
  assert.deepEqual(runWorklist({ items, search: "Parzellen 7631 und 8437" }), ["test-a"]);
  assert.deepEqual(runWorklist({ items, search: "Baden PARZELLEN: 8437 UND 7631" }), ["test-a"]);
  assert.deepEqual(runWorklist({ items, search: "Parzellen 7631 und 17631" }), []);
  assert.deepEqual(runWorklist({ items, search: "Parzellen:7631a" }), ["test-d"]);
});

test("abbreviated and semicolon-separated parcel searches use recorded parcels", () => {
  const items = [
    { id: "both", municipality: "Baden", parcel: "93, 148a" },
    { id: "street", municipality: "Baden", address: "Teststrasse 93", parcel: "148a" },
    { id: "other", municipality: "Aarau", parcel: "93; 148a" }
  ];
  for (const search of ["Parz. 93; 148a Baden", "Baden Parz.:93;148a", "Baden PARZELLEN 93;148A"]) {
    assert.deepEqual(runWorklist({ items, search }), ["both"], search);
  }
  assert.deepEqual(runWorklist({ items, search: "Parz. 93;148a", municipality: "Aarau" }), ["other"]);
  assert.deepEqual(runWorklist({ items, search: "Baden Parz. 93;148" }), []);
  assert.deepEqual(runWorklist({ items, search: "Baden Parz. 999" }), []);
});
