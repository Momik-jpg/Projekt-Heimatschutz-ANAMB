import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import vm from "node:vm";

const source = ["detail.js", "refresh.js"]
  .map((name) => readFileSync(new URL(`../public/js/${name}`, import.meta.url), "utf8"))
  .join("\n");

function createHarness() {
  const requests = [];
  const messages = [];
  const context = {
    state: { selectedId: null, sourceSummary: null },
    sessionReadStamp: () => 1,
    isCurrentSession: (stamp) => stamp === 1,
    isMaster: () => true,
    toast: (message) => messages.push(message),
    requestJson: (url) => new Promise((resolve, reject) => requests.push({ url, resolve, reject }))
  };
  vm.runInNewContext(source, context);
  return { context, requests, messages };
}

test("a delayed dashboard cannot replace counters or sync state from a newer response", async () => {
  const { context, requests } = createHarness();
  const older = context.loadDashboard();
  const newer = context.loadDashboard();
  requests[1].resolve({ total: 11, syncStatus: "new", municipalitySourcesSummary: "new sources" });
  await newer;
  requests[0].resolve({ total: 4, syncStatus: "old", municipalitySourcesSummary: "old sources" });
  await older;
  assert.equal(context.state.dashboard.total, 11);
  assert.equal(context.state.syncStatus, "new");
  assert.equal(context.state.sourceSummary, "new sources");
});

test("an error from a superseded dashboard request no longer interrupts the refresh", async () => {
  const { context, requests } = createHarness();
  const older = context.loadDashboard();
  const newer = context.loadDashboard();
  requests[1].resolve({ total: 11 });
  await newer;
  requests[0].reject(new Error("superseded fixture"));
  await assert.doesNotReject(older);
});

test("the newest dashboard error is still reported normally", async () => {
  const { context, requests } = createHarness();
  const current = context.loadDashboard();
  requests[0].reject(new Error("current fixture"));
  await assert.rejects(current, /current fixture/);
});

test("a stale administration response cannot overwrite source counts or users", async () => {
  const { context, requests } = createHarness();
  const older = context.loadAdminData();
  const newer = context.loadAdminData();
  const settle = (items, tag) => {
    for (const request of items) {
      request.resolve({ items: [tag], summary: tag, syncStatus: tag });
    }
  };
  settle(requests.slice(4), "new");
  await newer;
  settle(requests.slice(0, 4), "old");
  await older;
  assert.deepEqual(context.state.adminUsers, ["new"]);
  assert.equal(context.state.sourceSummary, "new");
  assert.equal(context.state.syncStatus, "new");
});

test("an older refresh blocked on administration does not render twice", async () => {
  const { context } = createHarness();
  const pending = [];
  let renders = 0;
  context.loadDashboard = async () => {};
  context.loadApplications = async () => ({ selectedId: null, detailRequest: 0 });
  context.loadAdminData = () => new Promise((resolve) => pending.push(resolve));
  context.renderAll = () => { renders++; };
  const older = context.refreshAll();
  await setImmediate();
  const newer = context.refreshAll();
  await setImmediate();
  pending[1]();
  await newer;
  pending[0]();
  await older;
  assert.equal(renders, 1);
});

test("a stale refresh error is suppressed while a current one is reported", async () => {
  const { context } = createHarness();
  const pending = [];
  context.loadDashboard = () => new Promise((_, reject) => pending.push(reject));
  context.loadApplications = async () => null;
  const older = context.refreshAll();
  const newer = context.refreshAll();
  pending[0](new Error("old"));
  pending[1](new Error("current"));
  await assert.doesNotReject(older);
  await assert.rejects(newer, /current/);
});
