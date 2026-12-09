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
  const select = { options: [] };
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

test("keeps an unchanged open municipality select intact across refreshes", () => {
  let writes = 0;
  const select = {
    value: "Baden",
    options: [{ value: "" }, { value: "Baden" }, { value: "Wettingen" }],
    set innerHTML(_markup) { writes += 1; }
  };
  const run = runViews({
    filters: { municipality: "Baden" },
    dashboard: { municipalities: ["Wettingen", "Baden"] },
    items: []
  }, { el: { fltMun: select } });

  run("renderMunicipalityOptions()");
  assert.equal(writes, 0);
  assert.equal(select.value, "Baden");
});

test("only offers to reset the filters when a filter or tab is active", () => {
  const base = { activeTab: "all", selectedRegions: new Set(),
    filters: { search: "  ", municipality: "", protection: "", workflow: "" } };
  assert.match(runViews(base)("worklistEmptyState()"), /Keine aktuellen Baugesuche/);
  assert.doesNotMatch(runViews(base)("worklistEmptyState()"), /data-reset-empty/);
  for (const state of [
    { ...base, activeTab: "important" },
    { ...base, selectedRegions: new Set(["Baden"]) },
    { ...base, filters: { ...base.filters, municipality: "Aarau" } }
  ]) {
    assert.match(runViews(state)("worklistEmptyState()"), /data-reset-empty/);
  }
});

test("puts older matches in the visible list while a structured filter is active", () => {
  const rows = [{ id: "old", publicationDate: "old" }, { id: "new", publicationDate: "new" }];
  const state = { activeTab: "all", selectedRegions: new Set(),
    filters: { search: "", municipality: "", protection: "", workflow: "" } };
  const run = runViews(state, { rows, daysUntil: (date) => date === "old" ? -30 : -2 });
  assert.equal(run("partitionWorklistRows(rows).olderRows[0].id"), "old");

  state.filters.workflow = "new";
  assert.equal(run("partitionWorklistRows(rows).olderRows.length"), 0);
  assert.equal(run("partitionWorklistRows(rows).recentRows.length"), 2);
});

test("treats whitespace, absent municipality and inactive selectors as no active filters", () => {
  const run = runViews({ activeTab: "all", selectedRegions: new Set(),
    filters: { search: "\t  ", municipality: "", protection: "", workflow: "" } });
  assert.equal(run("hasWorklistFilters()"), false);
});
