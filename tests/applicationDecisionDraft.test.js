import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const detailSource = readFileSync(new URL("../public/js/detail.js", import.meta.url), "utf8");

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
  vm.runInNewContext(detailSource, context);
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
