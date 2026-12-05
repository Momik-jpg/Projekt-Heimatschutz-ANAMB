import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { buildCsvResponse, escapeCsvValue } from "../server/httpSupportCore.js";
import { registerAdminRoutes } from "../server/routes/adminRoutes.js";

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

test("spreadsheet dialect keeps UTF-8 names and quotes semicolons with explicit CRLF records", () => {
  const rows = [{ municipality: "Möriken; Wildegg", note: "Hinweis\nZeile 2", count: -7 }];
  assert.equal(
    buildCsvResponse(rows, { dialect: "spreadsheet" }),
    '\uFEFFmunicipality;note;count\r\n"Möriken; Wildegg";"Hinweis\nZeile 2";-7'
  );
  assert.equal(
    buildCsvResponse(rows),
    'municipality,note,count\nMöriken; Wildegg,"Hinweis\nZeile 2",-7'
  );
});

test("spreadsheet CSV is explicit, has BOM bytes, and retains master-only access", async (context) => {
  const app = express();
  app.use((request, _response, next) => {
    request.currentUser = { role: request.get("x-fixture-role") };
    next();
  });
  registerAdminRoutes(app, {
    municipalitySourcesRepository: {
      exportCoverageRows: () => [{ municipality: "Möriken-Wildegg", note: "Erstens; zweitens" }]
    }
  });
  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${server.address().port}/api/admin/municipality-sources/export.csv`;
  const master = { headers: { "x-fixture-role": "Master" } };

  const denied = await fetch(`${url}?dialect=spreadsheet`);
  assert.equal(denied.status, 403);
  await denied.arrayBuffer();

  const defaultCsv = await fetch(url, master);
  assert.equal(await defaultCsv.text(), "municipality,note\nMöriken-Wildegg,Erstens; zweitens");
  const spreadsheet = await fetch(`${url}?dialect=spreadsheet`, master);
  assert.equal(spreadsheet.status, 200);
  assert.match(spreadsheet.headers.get("content-disposition") ?? "", /-tabellen\.csv/);
  const bytes = Buffer.from(await spreadsheet.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(bytes.subarray(3).toString("utf8"), 'municipality;note\r\nMöriken-Wildegg;"Erstens; zweitens"');

  const invalid = await fetch(`${url}?dialect=other`, master);
  assert.equal(invalid.status, 400);
  await invalid.arrayBuffer();
});
