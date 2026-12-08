import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const commentsSource = readFileSync(new URL("../public/js/comments.js", import.meta.url), "utf8");

function createHarness() {
  const pending = [];
  const harness = {
    setUnsavedDraftSource() {},
    el: {
      commentsList: { innerHTML: "" },
      commentCount: { textContent: "0" },
      commentInput: { value: "" },
      commentSubmit: { disabled: false }
    },
    state: { selectedId: "A", comments: [] },
    requestJson(url, options) {
      return new Promise((resolve, reject) => pending.push({ url, options, resolve, reject }));
    },
    busy(node, disabled) { node.disabled = disabled; },
    toast() {},
    escapeHtml: (value) => String(value),
    formatDateTime: (value) => value
  };
  vm.runInNewContext(commentsSource, harness);
  return { harness, pending };
}

test("ein alter Ladefehler ersetzt nicht die Kommentare des neuen Falls", async () => {
  const { harness, pending } = createHarness();
  const first = harness.loadComments("A");
  harness.state.selectedId = "B";
  const second = harness.loadComments("B");
  pending[1].resolve({ items: [{ userDisplayName: "Test", message: "Kommentar zu B" }] });
  await second;
  pending[0].reject(new Error("Alter Fehler zu A"));
  await first;
  assert.match(harness.el.commentsList.innerHTML, /Kommentar zu B/);
  assert.equal(harness.el.commentCount.textContent, "1");
});

test("nur der neueste Request für denselben Fall rendert", async () => {
  const { harness, pending } = createHarness();
  const first = harness.loadComments("A");
  const second = harness.loadComments("A");
  pending[1].resolve({ items: [{ userDisplayName: "Test", message: "Neuerer Stand" }] });
  await second;
  pending[0].resolve({ items: [{ userDisplayName: "Test", message: "Veralteter Stand" }] });
  await first;
  assert.match(harness.el.commentsList.innerHTML, /Neuerer Stand/);
});

test("ungesendete Entwürfe bleiben beim richtigen Baugesuch", () => {
  const { harness } = createHarness();
  harness.el.commentInput.value = "Entwurf für A";
  harness.rememberApplicationCommentDraft();
  harness.state.selectedId = "B";
  harness.renderApplicationCommentDraft();
  assert.equal(harness.el.commentInput.value, "");
  harness.el.commentInput.value = "Entwurf für B";
  harness.rememberApplicationCommentDraft();
  harness.state.selectedId = "A";
  harness.renderApplicationCommentDraft();
  assert.equal(harness.el.commentInput.value, "Entwurf für A");
  harness.resetApplicationComments();
  assert.equal(harness.el.commentInput.value, "");
  harness.renderApplicationCommentDraft();
  assert.equal(harness.el.commentInput.value, "");
});

test("Speicherantwort von A löscht den aktuellen Entwurf von B nicht", async () => {
  const { harness, pending } = createHarness();
  harness.el.commentInput.value = "Kommentar zu A";
  const saving = harness.submitApplicationComment();
  assert.match(pending[0].url, /\/A\/comments$/);
  assert.equal(pending[0].options.body.message, "Kommentar zu A");

  harness.state.selectedId = "B";
  harness.renderApplicationCommentDraft();
  harness.el.commentInput.value = "Entwurf zu B";
  harness.rememberApplicationCommentDraft();
  pending[0].resolve({});
  await saving;
  assert.equal(harness.el.commentInput.value, "Entwurf zu B");
  assert.equal(pending.length, 1);
  harness.state.selectedId = "A";
  harness.renderApplicationCommentDraft();
  assert.equal(harness.el.commentInput.value, "");
});

test("B kann speichern, während A noch speichert; nur der eigene Knopf bleibt gesperrt", async () => {
  const { harness, pending } = createHarness();
  harness.el.commentInput.value = "Kommentar A";
  const savingA = harness.submitApplicationComment();
  assert.equal(harness.el.commentSubmit.disabled, true);
  assert.equal(pending.length, 1);
  await harness.submitApplicationComment();
  assert.equal(pending.length, 1, "never duplicate the same pending submit");

  harness.state.selectedId = "B";
  harness.renderApplicationCommentDraft();
  assert.equal(harness.el.commentSubmit.disabled, false);
  harness.el.commentInput.value = "Kommentar B";
  const savingB = harness.submitApplicationComment();
  assert.equal(harness.el.commentSubmit.disabled, true);
  assert.match(pending[1].url, /\/B\/comments$/);
  assert.equal(pending[1].options.body.message, "Kommentar B");

  pending[0].resolve({});
  await savingA;
  assert.equal(harness.el.commentInput.value, "Kommentar B");
  assert.equal(harness.el.commentSubmit.disabled, true, "A must not enable B's pending button");

  pending[1].resolve({});
  await new Promise(setImmediate);
  pending[2].resolve({ items: [] });
  await savingB;
  assert.equal(harness.el.commentInput.value, "");
  assert.equal(harness.el.commentSubmit.disabled, false);
});

test("eine verspätete Antwort kann nach der Abmeldung keine neue Speicherung freigeben", async () => {
  const { harness, pending } = createHarness();
  harness.el.commentInput.value = "Alter Entwurf";
  const old = harness.submitApplicationComment();
  harness.resetApplicationComments();
  assert.equal(harness.el.commentSubmit.disabled, false);

  harness.el.commentInput.value = "Neuer Entwurf";
  const recent = harness.submitApplicationComment();
  pending[0].resolve({});
  await old;
  assert.equal(harness.el.commentInput.value, "Neuer Entwurf");
  assert.equal(harness.el.commentSubmit.disabled, true);

  pending[1].resolve({});
  await new Promise(setImmediate);
  pending[2].resolve({ items: [] });
  await recent;
  assert.equal(harness.el.commentSubmit.disabled, false);
});
