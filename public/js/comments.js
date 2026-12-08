function renderComments() {
  el.commentCount.textContent = String(state.comments.length);
  if (!state.comments.length) {
    el.commentsList.innerHTML = `<p class="src-meta">Noch keine Team-Kommentare.</p>`;
    return;
  }
  el.commentsList.innerHTML = state.comments
    .map((comment) => {
      const own = comment.userId === state.currentUser?.id ? " own" : "";
      return `<div class="comment${own}">
        <div class="comment-meta"><span><strong>${escapeHtml(comment.userDisplayName || "Team")}</strong><span class="role">${escapeHtml(comment.userRole || "")}</span></span><time>${escapeHtml(formatDateTime(comment.createdAt))}</time></div>
        <p>${escapeHtml(comment.message)}</p>
      </div>`;
    })
    .join("");
}

const applicationCommentDrafts = new Map();
const pendingCommentSubmissions = new Map();

function syncCommentLeaveGuard() {
  setUnsavedDraftSource("comments", applicationCommentDrafts.size > 0 || pendingCommentSubmissions.size > 0);
}

function rememberApplicationCommentDraft() {
  if (!state.selectedId) return;
  const message = el.commentInput.value;
  if (message) applicationCommentDrafts.set(state.selectedId, { message });
  else applicationCommentDrafts.delete(state.selectedId);
  syncCommentLeaveGuard();
}

function renderApplicationCommentDraft() {
  const draft = applicationCommentDrafts.get(state.selectedId)?.message ?? "";
  if (el.commentInput.value !== draft) el.commentInput.value = draft;
  updateCommentSubmitState();
}

function updateCommentSubmitState() {
  syncCommentLeaveGuard();
  const pending = pendingCommentSubmissions.has(state.selectedId);
  if (el.commentSubmit.disabled !== pending) busy(el.commentSubmit, pending, "Speichern...");
}

function resetApplicationComments() {
  latestCommentsRequest++;
  applicationCommentDrafts.clear();
  pendingCommentSubmissions.clear();
  state.comments = [];
  el.commentsList.textContent = "";
  el.commentCount.textContent = "0";
  renderApplicationCommentDraft();
}

async function submitApplicationComment() {
  const applicationId = state.selectedId;
  if (!applicationId || pendingCommentSubmissions.has(applicationId) || !el.commentInput.value.trim()) return;
  rememberApplicationCommentDraft();
  const draft = applicationCommentDrafts.get(applicationId);
  pendingCommentSubmissions.set(applicationId, draft);
  const isCurrentSubmission = () => pendingCommentSubmissions.get(applicationId) === draft;
  updateCommentSubmitState();
  try {
    await requestJson(`/api/applications/${encodeURIComponent(applicationId)}/comments`, {
      method: "POST",
      body: { message: draft.message }
    });
    if (!isCurrentSubmission()) return;
    if (applicationCommentDrafts.get(applicationId) === draft) {
      applicationCommentDrafts.delete(applicationId);
      syncCommentLeaveGuard();
    }
    if (state.selectedId === applicationId) {
      renderApplicationCommentDraft();
      await loadComments(applicationId);
    }
    if (isCurrentSubmission()) toast(
      state.selectedId === applicationId ? "Kommentar gespeichert." : `Kommentar zu ${applicationId} gespeichert.`
    );
  } catch (error) {
    if (isCurrentSubmission()) toast(
      state.selectedId === applicationId ? error.message : `Kommentar zu ${applicationId} konnte nicht gespeichert werden.`
    );
  } finally {
    if (isCurrentSubmission()) {
      pendingCommentSubmissions.delete(applicationId);
      updateCommentSubmitState();
    }
  }
}

let latestCommentsRequest = 0;

async function loadComments(applicationId) {
  if (!applicationId || state.selectedId !== applicationId) return;
  const request = ++latestCommentsRequest;
  const isCurrent = () => request === latestCommentsRequest && state.selectedId === applicationId;
  state.comments = [];
  el.commentCount.textContent = "–";
  el.commentsList.innerHTML = `<p class="src-meta">Team-Kommentare werden geladen.</p>`;
  try {
    const payload = await requestJson(`/api/applications/${encodeURIComponent(applicationId)}/comments`);
    if (!isCurrent()) return;
    state.comments = payload.items ?? [];
    renderComments();
  } catch (error) {
    if (!isCurrent()) return;
    el.commentsList.innerHTML = `<p class="src-meta">${escapeHtml(error.message)}</p>`;
  }
}
