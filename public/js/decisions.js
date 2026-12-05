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
let displayedDecision = null;
let decisionSession = 0;

function setDisplayedDecision(id, saved) {
  displayedDecision = id == null ? null : { id, saved };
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
  displayedDecision = null;
  el.fNote.value = "";
  el.fAssignee.value = "";
  el.fWorkflow.value = "new";
}

function clearAcceptedDecisionFields(id, changes, updated, fieldsAtSave) {
  const draft = caseDecisionDrafts.get(id);
  if (!draft) return;
  const fieldNames = { fWorkflow: "workflowStatus", fAssignee: "assignee", fNote: "note" };
  for (const [field, key] of Object.entries(fieldNames)) {
    if (Object.hasOwn(changes, key) && Object.hasOwn(updated, key) && draft[field] === fieldsAtSave[field]) {
      delete draft[field];
    }
  }
  if (!Object.keys(draft).length) caseDecisionDrafts.delete(id);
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
  let updated;
  try {
    updated = await requestJson(`/api/applications/${encodeURIComponent(applicationId)}`, {
      method: "PATCH",
      body: changes
    });
  } catch (error) {
    if (sessionAtSave === decisionSession) throw error;
    return;
  } finally {
    if (pendingDecisionWrites.get(applicationId) === decisionFieldsAtSave) {
      pendingDecisionWrites.delete(applicationId);
    }
  }
  if (sessionAtSave !== decisionSession) return;
  clearAcceptedDecisionFields(applicationId, changes, updated, decisionFieldsAtSave);
  const refreshDetails = state.selectedId === applicationId;
  const previous = state.items.find((item) => item.id === applicationId);
  const decisionFieldsBeforeRequest = previous && openedAtSave !== latestDetailRequest
    ? savedDecisionValues(previous)
    : decisionFieldsAtSave;
  if (refreshDetails) latestDetailRequest++;
  state.items = state.items.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));
  renderAll({ refreshDetails, decisionFieldsBeforeRequest });
  toast(message);
}
