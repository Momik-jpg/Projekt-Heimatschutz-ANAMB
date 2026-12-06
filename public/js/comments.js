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
let pendingCommentSubmission = null;

function rememberApplicationCommentDraft() {
  if (!state.selectedId) return;
  const message = el.commentInput.value;
  if (message) applicationCommentDrafts.set(state.selectedId, { message });
  else applicationCommentDrafts.delete(state.selectedId);
}

function renderApplicationCommentDraft() {
  const draft = applicationCommentDrafts.get(state.selectedId)?.message ?? "";
  if (el.commentInput.value !== draft) el.commentInput.value = draft;
}

function resetApplicationComments() {
  latestCommentsRequest++;
  applicationCommentDrafts.clear();
  if (pendingCommentSubmission) {
    pendingCommentSubmission = null;
    busy(el.commentSubmit, false);
  }
  state.comments = [];
  el.commentsList.textContent = "";
  el.commentCount.textContent = "0";
  renderApplicationCommentDraft();
}

async function submitApplicationComment() {
  const applicationId = state.selectedId;
  if (pendingCommentSubmission || !applicationId || !el.commentInput.value.trim()) return;
  rememberApplicationCommentDraft();
  const draft = applicationCommentDrafts.get(applicationId);
  pendingCommentSubmission = draft;
  busy(el.commentSubmit, true, "Speichern...");
  try {
    await requestJson(`/api/applications/${encodeURIComponent(applicationId)}/comments`, {
      method: "POST",
      body: { message: draft.message }
    });
    if (pendingCommentSubmission !== draft) return;
    if (applicationCommentDrafts.get(applicationId) === draft) {
      applicationCommentDrafts.delete(applicationId);
    }
    if (state.selectedId === applicationId) {
      renderApplicationCommentDraft();
      await loadComments(applicationId);
    }
    if (pendingCommentSubmission === draft) toast("Kommentar gespeichert.");
  } catch (error) {
    if (pendingCommentSubmission === draft) toast(error.message);
  } finally {
    if (pendingCommentSubmission === draft) {
      pendingCommentSubmission = null;
      busy(el.commentSubmit, false);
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
