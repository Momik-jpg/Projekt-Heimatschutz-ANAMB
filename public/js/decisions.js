function savedDecisionValues(item) {
  return {
    fWorkflow: item.workflowStatus in WORKFLOW ? item.workflowStatus : "new",
    fAssignee: item.assignee || "",
    fNote: item.note || ""
  };
}

// Keep per-case decisions in memory only. They are not comments or persisted changes.
const caseDecisionDrafts = new Map();
const pendingDecisionWrites = new Map();
const lastDecisionFieldWrite = new Map();
const decisionFieldNames = { fWorkflow: "workflowStatus", fAssignee: "assignee", fNote: "note" };
let decisionRevision = 0;
let displayedDecision = null;
let decisionSession = 0;

function updateDecisionSubmitState() {
  const pending = pendingDecisionWrites.has(state.selectedId);
  if (el.saveBtn) el.saveBtn.disabled = pending;
  if (el.clearBtn) el.clearBtn.disabled = pending;
  if (el.decisionPending) {
    const message = pending ? "Entscheidung wird gespeichert …" : "";
    if (el.decisionPending.textContent !== message) el.decisionPending.textContent = message;
  }
}

function updateNoteDraftStatus() {
  if (!el.noteDraftStatus) return;
  const item = displayedDecision?.id === state.selectedId
    ? state.items.find((entry) => entry.id === state.selectedId)
    : null;
  const changed = item && el.fNote.value !== displayedDecision.saved.fNote;
  el.noteDraftStatus.textContent = changed
    ? `Ungespeicherter Entwurf für ${item.id}${item.municipality ? ` · ${item.municipality}` : ""}`
    : "";
}

function setDisplayedDecision(id, saved) {
  displayedDecision = id == null ? null : { id, saved };
  updateNoteDraftStatus();
  updateDecisionSubmitState();
}

function rememberCurrentCaseDecision() {
  if (!displayedDecision || displayedDecision.id !== state.selectedId) return;
  const { id, saved } = displayedDecision;
  const pending = pendingDecisionWrites.get(id);
  const draft = Object.fromEntries(
    Object.entries(saved)
      .filter(([field, savedValue]) =>
        el[field].value !== savedValue || (pending && el[field].value !== pending[field]))
      .map(([field]) => [field, el[field].value])
  );
  if (Object.keys(draft).length) caseDecisionDrafts.set(id, draft);
  else caseDecisionDrafts.delete(id);
}

function resetApplicationDecisionDrafts() {
  decisionSession++;
  latestDetailRequest++;
  caseDecisionDrafts.clear();
  pendingDecisionWrites.clear();
  updateDecisionSubmitState();
  lastDecisionFieldWrite.clear();
  decisionRevision = 0;
  displayedDecision = null;
  updateNoteDraftStatus();
  el.fNote.value = "";
  el.fAssignee.value = "";
  el.fWorkflow.value = "new";
}

function clearAcceptedDecisionFields(id, changes, updated, fieldsAtSave) {
  const draft = caseDecisionDrafts.get(id);
  if (!draft) return;
  for (const [field, key] of Object.entries(decisionFieldNames)) {
    if (Object.hasOwn(changes, key) && Object.hasOwn(updated, key) && draft[field] === fieldsAtSave[field]) {
      delete draft[field];
    }
  }
  if (!Object.keys(draft).length) caseDecisionDrafts.delete(id);
}

function decisionListReadStamp() {
  return { session: decisionSession, revision: decisionRevision };
}

function isOlderApplicationSnapshot(incoming, current) {
  // The shared server clock only orders snapshots with known timestamps.
  // If either date is absent or invalid, keep the existing request-order rules.
  return Date.parse(incoming?.updatedAt) < Date.parse(current?.updatedAt);
}

function reconcileDecisionList(items, stamp) {
  if (stamp.session !== decisionSession) return null;

  const currentById = new Map(state.items.map((item) => [item.id, item]));
  return items.map((item) => {
    const current = currentById.get(item.id);
    if (isOlderApplicationSnapshot(item, current)) return current;
    if (stamp.revision === decisionRevision) return item;

    const writes = lastDecisionFieldWrite.get(item.id);
    if (!writes || !current) return item;
    const confirmed = {};
    for (const [key, revision] of writes) {
      if (revision > stamp.revision) confirmed[key] = current[key];
    }
    // Preserve only fields confirmed by a PATCH that finished during this read.
    // A list started after that PATCH still accepts all newer server values.
    return { ...item, ...confirmed };
  });
}

function rememberConfirmedDecision(id, changes, updated) {
  const fields = Object.values(decisionFieldNames).filter((key) =>
    Object.hasOwn(changes, key) && Object.hasOwn(updated, key));
  if (!fields.length) return;

  const revision = ++decisionRevision;
  const writes = lastDecisionFieldWrite.get(id) ?? new Map();
  for (const key of fields) writes.set(key, revision);
  lastDecisionFieldWrite.set(id, writes);
}

async function patchSelectedApplication(changes, message) {
  const applicationId = state.selectedId;
  if (!applicationId) return;
  if (pendingDecisionWrites.has(applicationId)) {
    toast("Für diesen Fall läuft bereits ein Speichervorgang.");
    return;
  }
  const openedAtSave = latestDetailRequest;
  const sessionAtSave = decisionSession;
  const decisionFieldsAtSave = {
    fWorkflow: el.fWorkflow.value,
    fAssignee: el.fAssignee.value,
    fNote: el.fNote.value
  };
  pendingDecisionWrites.set(applicationId, decisionFieldsAtSave);
  updateDecisionSubmitState();
  let updated;
  try {
    updated = await requestJson(`/api/applications/${encodeURIComponent(applicationId)}`, {
      method: "PATCH",
      body: changes
    });
  } catch (error) {
    if (sessionAtSave !== decisionSession) return;
    if (state.selectedId === applicationId) throw error;
    toast(`Entscheidung zu Fall ${applicationId} konnte nicht gespeichert werden.`);
    return;
  } finally {
    if (pendingDecisionWrites.get(applicationId) === decisionFieldsAtSave) {
      pendingDecisionWrites.delete(applicationId);
      updateDecisionSubmitState();
    }
  }
  if (sessionAtSave !== decisionSession) return;
  clearAcceptedDecisionFields(applicationId, changes, updated, decisionFieldsAtSave);
  const refreshDetails = state.selectedId === applicationId;
  const previous = state.items.find((item) => item.id === applicationId);
  if (isOlderApplicationSnapshot(updated, previous)) {
    // A later server snapshot is already visible. Keep it without treating
    // this response as a newer confirmed write for other in-flight reads.
    if (refreshDetails) renderDetail(decisionFieldsAtSave);
    toast(refreshDetails ? `${message} Neuerer Fallstand bleibt sichtbar.` : `Fall ${applicationId}: ${message}`);
    return;
  }
  rememberConfirmedDecision(applicationId, changes, updated);
  const decisionFieldsBeforeRequest = previous && openedAtSave !== latestDetailRequest
    ? savedDecisionValues(previous)
    : decisionFieldsAtSave;
  if (refreshDetails) latestDetailRequest++;
  state.items = state.items.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));
  renderAll({ refreshDetails, decisionFieldsBeforeRequest });
  if (refreshDetails && el.noteDraftStatus && Object.hasOwn(updated, "note") &&
      previous?.note !== updated.note && el.fNote.value === (updated.note || "")) {
    el.noteDraftStatus.textContent = "Notiz gespeichert.";
  }
  toast(state.selectedId === applicationId ? message : `Fall ${applicationId}: ${message}`);
}
