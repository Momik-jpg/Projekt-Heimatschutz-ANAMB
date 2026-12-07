import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const sourceCode = readFileSync(new URL("../public/js/detail.js", import.meta.url), "utf8");

function findSources(query, catalogItems, items = []) {
  const context = { state: { sourceSearch: query, sourceCatalog: catalogItems, municipalitySources: items } };
  vm.createContext(context);
  vm.runInContext(sourceCode, context);
  return [...vm.runInContext("sourceRows().map((source) => source.municipality)", context)];
}

const catalog = [
  { municipality: "Küttigen", primarySourceName: "Beispielportal", primarySourceOperator: "Region Ost" },
  { municipality: "Möhlin", primarySourceName: "Beispielportal", rationale: "Quelle prüfen" }
];

test("Gemeindequellen lassen sich mit Umlaut, ohne Akzent und ausgeschrieben finden", () => {
  for (const query of ["Küttigen", "Kuttigen", "Kuettigen", "Ku\u0308ttigen"]) {
    assert.deepEqual(findSources(query, catalog), ["Küttigen"], query);
  }
});

test("alle Suchwörter müssen passen, auch in unterschiedlichen Quellfeldern", () => {
  assert.deepEqual(findSources("portal kuettigen", catalog), ["Küttigen"]);
  assert.deepEqual(findSources("region kuttigen", catalog), ["Küttigen"]);
  assert.deepEqual(findSources("moehlin prufen", catalog), ["Möhlin"]);
  assert.deepEqual(findSources("portal nicht-vorhanden", catalog), []);
  assert.deepEqual(findSources("   ", catalog), ["Küttigen", "Möhlin"]);
});

test("Suche funktioniert auch mit Betriebsquellen, wenn der Katalog fehlt", () => {
  const items = [{ id: "synthetic-source", municipality: "Egliswil", notes: "Quelle prüfen" }];
  assert.deepEqual(findSources("pruefen egliswil", [], items), ["Egliswil"]);
});
