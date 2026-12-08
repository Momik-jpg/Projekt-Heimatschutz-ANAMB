import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const decisionSource = readFileSync(new URL("../public/js/decisions.js", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../public/js/detail.js", import.meta.url), "utf8");
const refreshSource = readFileSync(new URL("../public/js/refresh.js", import.meta.url), "utf8");

function createHarness() {
  const pending = [];
  const nodes = {};
  const el = new Proxy(nodes, {
    get: (target, key) => (target[key] ??= {
      value: "", textContent: "", innerHTML: "",
      classList: { add() {}, remove() {}, toggle() {} }
    })
  });
  const messages = [];
  const empty = () => "";
  const context = {
    setUnsavedDraftSource() {},
    state: {
      selectedId: null,
      items: [{ id: "A", isRead: true, workflowStatus: "new" }, { id: "B", isRead: true, workflowStatus: "new" }]
    },
    el, WORKFLOW: { new: {}, "under-review": {} },
    protectionMeta: () => ({ cls: "", label: "" }),
    dueMeta: () => ({ cls: "", txt: "" }),
    preferredMunicipalitySourceLink: () => ({}),
    readableAddress: empty, formatDate: empty, objectionDeadline: empty, readableProject: empty,
    agisHref: empty, buildDataLinkLabel: empty, recommendationTitle: empty, recommendationText: empty,
    escapeHtml: String, renderApplicationCommentDraft() {},
    loadComments() {}, toast: (message) => messages.push(message),
    requestJson: (url) => new Promise((resolve, reject) => pending.push({ url, resolve, reject }))
  };
  vm.runInNewContext([decisionSource, detailSource, refreshSource].join("\n"), context);
  for (const name of ["renderTable", "renderAiMeta", "renderSourceEvidence", "renderTimeline", "updateMap", "agisHref", "buildDataLinkLabel",
    "renderMunicipalityOptions", "updateTabCounts", "renderDashboard", "renderSources", "renderImportPane", "renderKeys"]) {
    context[name] = () => {};
  }
  return { context, pending, messages };
}

test("verspätete Details überschreiben keine geänderte Entscheidungsnotiz", async () => {
  const { context, pending } = createHarness();
  const selection = context.selectItem("A");
  context.el.fNote.value = "Noch nicht gespeicherte Notiz";

  pending[0].resolve({ id: "A", note: "Notiz vom Server", assignee: "Team A" });
  await selection;
  assert.equal(context.el.fNote.value, "Noch nicht gespeicherte Notiz");
  assert.equal(context.el.fAssignee.value, "Team A");
});

test("nach erneutem Öffnen wird nur die neueste Antwort für den gleichen Fall übernommen", async () => {
  const { context, pending } = createHarness();
  const first = context.selectItem("A");
  const second = context.selectItem("A");
  pending[1].resolve({ id: "A", note: "Aktuelle Notiz" });
  await second;
  pending[0].resolve({ id: "A", note: "Veraltete Notiz" });
  await first;
  assert.equal(context.el.fNote.value, "Aktuelle Notiz");
});

test("ein alter Fehler wird nach Wechsel zu einem anderen Fall nicht angezeigt", async () => {
  const { context, pending, messages } = createHarness();
  const first = context.selectItem("A");
  const second = context.selectItem("B");
  pending[1].resolve({ id: "B" });
  await second;
  pending[0].reject(new Error("Alter Fehler"));
  await first;
  assert.deepEqual(messages, []);
});

test("denselben Fall erneut öffnen verwirft den begonnenen Entwurf nicht", async () => {
  const { context, pending } = createHarness();
  const first = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Gespeicherte Notiz", assignee: "Team A" });
  await first;

  context.el.fNote.value = "Entwurf zu A";
  const second = context.selectItem("A");
  const duringReload = context.el.fNote.value;
  pending[1].resolve({ id: "A", note: "Gespeicherte Notiz", assignee: "Team B" });
  await second;

  assert.equal(duringReload, "Entwurf zu A");
  assert.equal(context.el.fNote.value, "Entwurf zu A");
  assert.equal(context.el.fAssignee.value, "Team B");
});

test("das Speichern erfasst nur die gesendete Version, ohne spätere Eingaben zu verwerfen", async () => {
  const { context, pending } = createHarness();
  const opening = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Alter Stand" });
  await opening;

  context.el.fNote.value = "Gesendeter Stand";
  const save = context.patchSelectedApplication({ note: "Gesendeter Stand" }, "Gespeichert");
  context.el.fNote.value = "Neuer noch ungespeicherter Stand";
  pending[1].resolve({ id: "A", note: "Gesendeter Stand" });
  await save;

  assert.equal(context.state.items[0].note, "Gesendeter Stand");
  assert.equal(context.el.fNote.value, "Neuer noch ungespeicherter Stand");
});

test("ein verspätetes Speichern am ersten Fall berührt die Felder des nächsten Falls nicht", async () => {
  const { context, pending } = createHarness();
  const first = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Alter Stand A" });
  await first;
  const save = context.patchSelectedApplication({ note: "Gesendet A" }, "Gespeichert");

  const second = context.selectItem("B");
  pending[2].resolve({ id: "B", note: "Alter Stand B" });
  await second;
  context.el.fNote.value = "Entwurf B";

  pending[1].resolve({ id: "A", note: "Gesendet A" });
  await save;
  assert.equal(context.state.items[0].note, "Gesendet A");
  assert.equal(context.el.fNote.value, "Entwurf B");
});

test("lokale Entscheidungsfelder bleiben beim Wechsel zwischen zwei Fällen getrennt", async () => {
  const { context, pending } = createHarness();
  const openA = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Gespeichert A", assignee: "Team A" });
  await openA;
  context.el.fNote.value = "Entwurf A";

  const openB = context.selectItem("B");
  pending[1].resolve({ id: "B", note: "Gespeichert B", assignee: "Team B" });
  await openB;
  context.el.fNote.value = "Entwurf B";

  const reopenA = context.selectItem("A");
  assert.equal(context.el.fNote.value, "Entwurf A");
  pending[2].resolve({ id: "A", note: "Neue Servernotiz A", assignee: "Neues Team A" });
  await reopenA;
  assert.equal(context.el.fNote.value, "Entwurf A");
  assert.equal(context.el.fAssignee.value, "Neues Team A");

  const reopenB = context.selectItem("B");
  pending[3].resolve({ id: "B", note: "Gespeichert B", assignee: "Team B" });
  await reopenB;
  assert.equal(context.el.fNote.value, "Entwurf B");
});

test("spätes Speichern löscht nicht den neueren Entwurf eines inzwischen verlassenen Falls", async () => {
  const { context, pending } = createHarness();
  const openA = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Alter Stand" });
  await openA;
  context.el.fNote.value = "Gesendet";
  const save = context.patchSelectedApplication({ note: "Gesendet" }, "Gespeichert");
  context.el.fNote.value = "Spätere Notiz";
  const openB = context.selectItem("B");
  pending[2].resolve({ id: "B", note: "Server B" });
  await openB;
  pending[1].resolve({ id: "A", note: "Gesendet" });
  await save;

  const reopen = context.selectItem("A");
  pending[3].resolve({ id: "A", note: "Gesendet" });
  await reopen;
  assert.equal(context.el.fNote.value, "Spätere Notiz");
});

test("ein Entwurf kann während des Speicherns auch zum alten Wert zurückkehren", async () => {
  const { context, pending } = createHarness();
  const openA = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Alter Stand" });
  await openA;
  context.el.fNote.value = "Vorgemerkte Änderung";
  const save = context.patchSelectedApplication({ note: "Vorgemerkte Änderung" }, "Gespeichert");
  context.el.fNote.value = "Alter Stand";

  const openB = context.selectItem("B");
  pending[2].resolve({ id: "B" });
  await openB;
  pending[1].resolve({ id: "A", note: "Vorgemerkte Änderung" });
  await save;

  const reopen = context.selectItem("A");
  pending[3].resolve({ id: "A", note: "Vorgemerkte Änderung" });
  await reopen;
  assert.equal(context.el.fNote.value, "Alter Stand");
});

test("die Abmeldung leert den Entwurf und verhindert späte Übernahmen", async () => {
  const { context, pending, messages } = createHarness();
  const first = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Gespeichert A" });
  await first;
  context.el.fNote.value = "Nicht übernehmen";
  const save = context.patchSelectedApplication({ note: "Nicht übernehmen" }, "Gespeichert");
  await Promise.resolve();
  context.resetApplicationDecisionDrafts();
  context.state.selectedId = null;
  assert.equal(context.el.fNote.value, "");

  const nextLogin = context.selectItem("A");
  pending[2].resolve({ id: "A", note: "Nach neuer Anmeldung" });
  await nextLogin;
  pending[1].resolve({ id: "A", note: "Nicht übernehmen" });
  await save;
  assert.equal(context.el.fNote.value, "Nach neuer Anmeldung");
  assert.deepEqual(messages, []);
});

test("ein vor dem Speichern gestarteter Listenabruf behält bestätigte Änderungen", async () => {
  const { context, pending } = createHarness();
  const openA = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "Vorher", assignee: "Team alt" });
  await openA;

  const refresh = context.loadApplications();
  context.el.fNote.value = "Gerade gespeichert";
  const save = context.patchSelectedApplication({ note: "Gerade gespeichert" }, "Gespeichert");
  pending[2].resolve({ id: "A", note: "Gerade gespeichert", assignee: "Team alt" });
  await save;

  pending[1].resolve({ items: [{ id: "A", note: "Vorher", assignee: "Anderes Team" }] });
  await refresh;
  assert.equal(context.state.items[0].note, "Gerade gespeichert");
  assert.equal(context.state.items[0].assignee, "Anderes Team");

  const nextRefresh = context.loadApplications();
  pending[3].resolve({ items: [{ id: "A", note: "Danach serverseitig geändert" }] });
  await nextRefresh;
  assert.equal(context.state.items[0].note, "Danach serverseitig geändert");
});

test("eine verspätete Arbeitsliste überschreibt keine neuere Liste", async () => {
  const { context, pending } = createHarness();
  const old = context.loadApplications();
  const newer = context.loadApplications();
  pending[1].resolve({ items: [{ id: "B", note: "Aktuelle Liste" }] });
  await newer;
  pending[0].resolve({ items: [{ id: "A", note: "Veraltete Liste" }] });
  await old;
  assert.equal(context.state.items[0].id, "B");
});

test("eine Listenanfrage aus einer abgemeldeten Sitzung wird verworfen", async () => {
  const { context, pending } = createHarness();
  const old = context.loadApplications();
  context.resetApplicationDecisionDrafts();
  context.state.items = [];

  pending[0].resolve({ items: [{ id: "A", note: "Alte Sitzung" }] });
  assert.equal(await old, null);
  assert.equal(context.state.items.length, 0);
});

test("Speichersteuerung folgt dem ausgewählten Fall und ignoriert alte Abschlüsse", async () => {
  const { context, pending, messages } = createHarness();
  let opening = context.selectItem("A");
  pending[0].resolve({ id: "A", note: "A" });
  await opening;
  const firstWrite = context.patchSelectedApplication({ note: "A gespeichert" }, "Gespeichert");
  assert.equal(context.el.saveBtn.disabled, true);
  assert.equal(context.el.clearBtn.disabled, true);
  assert.match(context.el.decisionPending.textContent, /gespeichert/);

  opening = context.selectItem("B");
  pending[2].resolve({ id: "B", note: "B" });
  await opening;
  assert.equal(context.el.saveBtn.disabled, false);
  assert.equal(context.el.clearBtn.disabled, false);
  assert.equal(context.el.decisionPending.textContent, "");
  const secondWrite = context.patchSelectedApplication({ note: "B gespeichert" }, "Gespeichert");

  pending[1].resolve({ id: "A", note: "A gespeichert" });
  await firstWrite;
  assert.equal(context.el.saveBtn.disabled, true);
  assert.equal(context.el.clearBtn.disabled, true);
  assert.match(messages.at(-1), /Fall A/);

  pending[3].resolve({ id: "B", note: "B gespeichert" });
  await secondWrite;
  assert.equal(context.el.saveBtn.disabled, false);
  assert.equal(context.el.clearBtn.disabled, false);
  assert.equal(context.el.decisionPending.textContent, "");
});

test("eine ältere Speicherantwort setzt neuere Falldaten nicht auf den alten Stand zurück", async () => {
  const { context, pending } = createHarness();
  const opened = context.selectItem("A");
  pending[0].resolve({
    id: "A", workflowStatus: "new", note: "Vorher", description: "Alte Publikation",
    updatedAt: "2026-06-25T10:00:00.000Z"
  });
  await opened;
  context.el.fNote.value = "Erste Entscheidung";
  const save = context.patchSelectedApplication({ note: "Erste Entscheidung" }, "Gespeichert");

  const refresh = context.loadApplications();
  pending[2].resolve({ items: [{
    id: "A", workflowStatus: "new", note: "Neuere Entscheidung", description: "Berichtigte Publikation",
    updatedAt: "2026-06-25T10:03:00.000Z"
  }] });
  await refresh;
  pending[1].resolve({
    id: "A", workflowStatus: "new", note: "Erste Entscheidung", description: "Alte Publikation",
    updatedAt: "2026-06-25T10:02:00.000Z"
  });
  await save;

  assert.equal(context.state.items[0].description, "Berichtigte Publikation");
  assert.equal(context.state.items[0].note, "Neuere Entscheidung");
  assert.equal(context.el.fNote.value, "Neuere Entscheidung");
});

test("eine alte Detailantwort überschreibt keinen neueren importierten Listenstand", async () => {
  const { context, pending } = createHarness();
  const opening = context.selectItem("A");
  const refresh = context.loadApplications();
  pending[1].resolve({ items: [{
    id: "A", note: "Aktuelle Notiz", description: "Neuere Publikation",
    updatedAt: "2026-06-25T10:03:00.000Z"
  }] });
  await refresh;
  context.renderAll();
  pending[0].resolve({
    id: "A", note: "Alte Notiz", description: "Alte Publikation",
    updatedAt: "2026-06-25T10:02:00.000Z"
  });
  await opening;
  assert.equal(context.state.items[0].description, "Neuere Publikation");
  assert.equal(context.el.fNote.value, "Aktuelle Notiz");
});

test("eine alte Liste behält den neueren Detailstand und übernimmt andere Fälle", async () => {
  const { context, pending } = createHarness();
  const refresh = context.loadApplications();
  const opening = context.selectItem("A");
  pending[1].resolve({
    id: "A", note: "Neuere Details", description: "Berichtigter Text",
    updatedAt: "2026-06-25T10:03:00.000Z"
  });
  await opening;
  pending[0].resolve({ items: [{
    id: "A", note: "Alte Notiz", description: "Alter Text",
    updatedAt: "2026-06-25T10:02:00.000Z"
  }, {
    id: "B", description: "Anderer aktualisierter Fall",
    updatedAt: "2026-06-25T10:01:00.000Z"
  }] });
  await refresh;
  assert.equal(context.state.items[0].description, "Berichtigter Text");
  assert.equal(context.state.items[0].note, "Neuere Details");
  assert.equal(context.state.items[1].description, "Anderer aktualisierter Fall");
});
