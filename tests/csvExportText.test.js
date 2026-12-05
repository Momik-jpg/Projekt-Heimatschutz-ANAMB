import assert from "node:assert/strict";
import test from "node:test";
import { buildCsvResponse, escapeCsvValue } from "../server/httpSupportCore.js";

test("CSV keeps spreadsheet-looking strings as text without changing numbers", () => {
  assert.equal(escapeCsvValue("+ Hinweis"), `"'+ Hinweis"`);
  assert.equal(escapeCsvValue("  - interner Vermerk"), `"'  - interner Vermerk"`);
  assert.equal(escapeCsvValue("＋ Hinweis"), `"'＋ Hinweis"`);
  assert.equal(escapeCsvValue(-7), "-7");
  assert.equal(escapeCsvValue("Möriken-Wildegg"), "Möriken-Wildegg");
  assert.equal(escapeCsvValue(null), "");
});

test("CSV quotes CR, LF, commas and double quotes without splitting an entry", () => {
  assert.equal(escapeCsvValue("Zeile 1\rZeile 2"), '"Zeile 1\rZeile 2"');
  assert.equal(escapeCsvValue("Zeile 1\nZeile 2"), '"Zeile 1\nZeile 2"');
  assert.equal(escapeCsvValue('Notiz, "offen"'), '"Notiz, ""offen"""');
  assert.equal(
    buildCsvResponse([{ municipality: "Aarau", note: "Erster Abschnitt\rZweiter Abschnitt", count: -7 }]),
    'municipality,note,count\nAarau,"Erster Abschnitt\rZweiter Abschnitt",-7'
  );
});
