let latestRefreshRequest = 0;
let latestDashboardRequest = 0;
let latestAdminRequest = 0;

const isLatestRefresh = (request) => request === null || request === latestRefreshRequest;

async function loadDashboard(refresh = null) {
  const request = ++latestDashboardRequest;
  const stamp = sessionReadStamp();
  const current = () => request === latestDashboardRequest && isLatestRefresh(refresh) && isCurrentSession(stamp);
  try {
    const dashboard = await requestJson("/api/dashboard");
    if (!current()) return;
    state.dashboard = dashboard;
    state.syncStatus = dashboard.syncStatus ?? null;
    state.sourceSummary = dashboard.municipalitySourcesSummary ?? state.sourceSummary;
  } catch (error) {
    if (current()) throw error;
  }
}

let latestApplicationsRequest = 0;

async function loadApplications() {
  const request = ++latestApplicationsRequest;
  const stamp = decisionListReadStamp();
  let payload;
  try {
    payload = await requestJson("/api/applications");
  } catch (error) {
    if (request === latestApplicationsRequest) throw error;
    return null;
  }
  if (request !== latestApplicationsRequest) return null;
  const items = reconcileDecisionList(payload.items ?? [], stamp);
  if (!items) return null;

  const previous = state.items.find((item) => item.id === state.selectedId);
  state.items = items;
  if (state.selectedId && !state.items.some((item) => item.id === state.selectedId)) {
    rememberCurrentCaseDecision();
    state.selectedId = null;
  }
  return {
    selectedId: state.selectedId,
    detailRequest: latestDetailRequest,
    decisionFieldsBeforeRequest: state.selectedId && previous ? savedDecisionValues(previous) : null
  };
}

async function loadAdminData(refresh = null) {
  const request = ++latestAdminRequest;
  if (!isMaster()) {
    state.municipalitySources = [];
    state.sourceCatalog = [];
    state.registrationKeys = [];
    state.adminUsers = [];
    return;
  }
  const stamp = sessionReadStamp();
  const current = () => request === latestAdminRequest && isLatestRefresh(refresh) && isCurrentSession(stamp);
  try {
    const [sources, keys, users, syncSettings] = await Promise.all([
      requestJson("/api/admin/municipality-sources"),
      requestJson("/api/admin/registration-keys"),
      requestJson("/api/admin/users"),
      requestJson("/api/admin/sync-settings")
    ]);
    if (!current()) return;
    state.municipalitySources = sources.items ?? [];
    state.sourceCatalog = sources.catalogItems ?? [];
    state.sourceReport = sources.report ?? null;
    state.sourceSummary = sources.summary ?? state.sourceSummary;
    state.registrationKeys = keys.items ?? [];
    state.adminUsers = users.items ?? [];
    state.syncStatus = syncSettings.syncStatus ?? state.syncStatus;
  } catch (error) {
    if (current()) toast(error.message);
  }
}

async function refreshAll() {
  const request = ++latestRefreshRequest;
  const stamp = sessionReadStamp();
  const current = () => isLatestRefresh(request) && isCurrentSession(stamp);
  try {
    const [, previous] = await Promise.all([loadDashboard(request), loadApplications()]);
    if (!previous || !current()) return;
    await loadAdminData(request);
    if (!current()) return;
    // A refreshed list must not overwrite a local edit or redraw a different
    // case that was opened or saved while the administration data was loading.
    const refreshDetails = previous.selectedId === state.selectedId && previous.detailRequest === latestDetailRequest;
    renderAll({ refreshDetails, decisionFieldsBeforeRequest: previous.decisionFieldsBeforeRequest });
    if (state.selectedId) loadComments(state.selectedId);
  } catch (error) {
    if (current()) throw error;
  }
}
