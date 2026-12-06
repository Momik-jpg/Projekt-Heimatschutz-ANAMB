import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function fixture() {
  const requests = [];
  const messages = [];
  const context = vm.createContext({
    fetch: () => new Promise((resolve) => requests.push(resolve)),
    resetApplicationComments() {},
    resetApplicationDecisionDrafts() {}
  });
  for (const name of ["core.js", "views.js", "detail.js", "refresh.js"]) {
    const uri = new URL("../public/js/" + name, import.meta.url);
    vm.runInContext(readFileSync(uri, "utf8"), context, { filename: name });
  }
  context.showAuthPanel = () => {};
  context.updateMap = () => {};
  context.toast = (text) => messages.push(text);
  const state = vm.runInContext("state", context);
  const el = vm.runInContext("el", context);
  return { context, state, el, requests, messages };
}

function response(status, payload) {
  return {
    status,
    ok: status === 200,
    headers: { get: () => "application/json" },
    json: async () => payload
  };
}

test("ein veralteter 401-Status beendet nicht die neue Sitzung", async () => {
  const { context, state, requests } = fixture();
  context.setSessionUser({ role: "Master" });
  const request = context.requestJson("/api/dashboard");
  const later = { role: "Team" };
  context.setSessionUser(later);
  requests[0](response(401, { error: "Alte Sitzung" }));

  await assert.rejects(request, /Alte Sitzung/);
  assert.equal(state.currentUser, later);
});

test("401 für die noch aktive Sitzung führt weiterhin zur Abmeldung", async () => {
  const { context, state, requests } = fixture();
  context.setSessionUser({ role: "Team" });
  const request = context.requestJson("/api/dashboard");
  requests[0](response(401, { error: "Sitzung beendet" }));

  await assert.rejects(request, /Sitzung beendet/);
  assert.equal(state.currentUser, null);
});

test("verzögerte Admin-Daten werden nach dem Sitzungswechsel nicht dargestellt", async () => {
  const { context, state, requests } = fixture();
  context.setSessionUser({ role: "Master" });
  const pending = context.loadAdminData();
  context.setSessionUser({ role: "Team" });
  requests[0](response(200, { items: [{ id: "fixture-source" }] }));
  requests[1](response(200, { items: [{ id: "fixture-key" }] }));
  requests[2](response(200, { items: [{ id: "fixture-user" }] }));
  requests[3](response(200, { syncStatus: { enabled: true } }));
  await pending;

  assert.equal(state.registrationKeys.length, 0);
  assert.equal(state.adminUsers.length, 0);
  assert.equal(state.municipalitySources.length, 0);
  assert.equal(state.syncStatus, null);
});

test("Abmeldung räumt geladene Admin-Daten aus Browserzustand und Ansicht", () => {
  const { context, state, el } = fixture();
  context.setSessionUser({ role: "Master" });
  state.registrationKeys = [{ id: "fixture-key" }];
  state.adminUsers = [{ id: "fixture-user" }];
  el.keysBody = { textContent: "fixture only" };

  context.showLoggedOut();

  assert.equal(state.registrationKeys.length, 0);
  assert.equal(state.adminUsers.length, 0);
  assert.equal(el.keysBody.textContent, "");
});

test("ein Dashboard-Abruf aus der früheren Sitzung bleibt ohne Wirkung", async () => {
  const { context, state, requests } = fixture();
  context.setSessionUser({ role: "Master" });
  const pending = context.loadDashboard();
  context.showLoggedOut();
  requests[0](response(200, { syncStatus: { enabled: true } }));
  await pending;

  assert.equal(state.dashboard, null);
  assert.equal(state.syncStatus, null);
});

test("auch eine erneute Anmeldung desselben Benutzers erhält eine neue Sitzungsmarke", async () => {
  const { context, state, requests } = fixture();
  const sameUser = { role: "Team" };
  context.setSessionUser(sameUser);
  const old = context.requestJson("/api/dashboard");
  context.showLoggedOut();
  context.setSessionUser(sameUser);
  requests[0](response(401, { error: "Vor der erneuten Anmeldung" }));

  await assert.rejects(old, /Vor der erneuten Anmeldung/);
  assert.equal(state.currentUser, sameUser);
});
