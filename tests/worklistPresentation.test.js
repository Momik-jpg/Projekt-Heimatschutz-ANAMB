import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const viewsSource = readFileSync(new URL("../public/js/views.js", import.meta.url), "utf8");

function runViews(state, extra = {}) {
  const context = vm.createContext({ state, escapeHtml: String, ...extra });
  vm.runInContext(viewsSource, context);
  return (expression) => vm.runInContext(expression, context);
}

test("preserves a municipality filter when the refreshed data no longer lists that municipality", () => {
  const select = {};
  const run = runViews({
    filters: { municipality: "Aarau" },
    dashboard: { municipalities: ["Baden"] },
    items: [{ municipality: "Wettingen" }]
  }, { el: { fltMun: select } });

  run("renderMunicipalityOptions()");

  assert.equal(select.value, "Aarau");
  assert.match(select.innerHTML, /value="Aarau"/);
  assert.match(select.innerHTML, /value="Wettingen"/);
});
