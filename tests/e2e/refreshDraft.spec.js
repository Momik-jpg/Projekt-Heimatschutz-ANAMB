import { expect, test } from "@playwright/test";

test("Beim Synchronisieren bleibt eine ungespeicherte Notiz erhalten", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const initial = {
    id: "DRAFT-FIXTURE",
    municipality: "Aarau",
    description: "Synthetisches Baugesuch",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    note: "Gespeicherte Ausgangsnotiz",
    assignee: "Team vor dem Sync",
    isRead: true
  };
  let refreshed = false;
  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route("**/api/applications", async (route) => {
    if (!refreshed) return route.fulfill({ json: { items: [initial] } });
    requested.resolve();
    await release.promise;
    return route.fulfill({ json: { items: [{ ...initial, note: "Servernotiz nach dem Sync", assignee: "Team nach dem Sync" }] } });
  });
  await page.route("**/api/applications/DRAFT-FIXTURE", (route) => route.fulfill({ json: initial }));
  await page.route("**/api/applications/DRAFT-FIXTURE/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/sync", (route) => {
    refreshed = true;
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await page.getByRole("button", { name: /Fall DRAFT-FIXTURE.*öffnen/ }).click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  const assignee = page.getByRole("textbox", { name: "Zuständig" });
  await expect(note).toHaveValue("Gespeicherte Ausgangsnotiz");

  await note.fill("Mein Entwurf vor dem Sync");
  try {
    await page.locator("#syncBtn").click();
    await requested.promise;
    await note.fill("Mein fortgesetzter Entwurf");
  } finally {
    release.resolve();
  }

  await expect(assignee).toHaveValue("Team nach dem Sync");
  await expect(note).toHaveValue("Mein fortgesetzter Entwurf");
});

test("eine verspätete Arbeitsliste kann einen bestätigten Speicherstand nicht zurücksetzen", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const initial = {
    id: "SAVED-FIXTURE",
    municipality: "Aarau",
    description: "Synthetisches Baugesuch",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    note: "Alte Servernotiz",
    assignee: "Team",
    isRead: true
  };
  let refreshed = false;
  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route("**/api/applications", async (route) => {
    if (!refreshed) return route.fulfill({ json: { items: [initial] } });
    requested.resolve();
    await release.promise;
    return route.fulfill({ json: { items: [{ ...initial, description: "Aktualisierte Projektbeschreibung" }] } });
  });
  await page.route("**/api/applications/SAVED-FIXTURE", async (route) => {
    const value = route.request().method() === "PATCH" ? route.request().postDataJSON() : {};
    return route.fulfill({ json: { ...initial, ...value } });
  });
  await page.route("**/api/applications/SAVED-FIXTURE/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/sync", (route) => {
    refreshed = true;
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await page.getByRole("button", { name: /Fall SAVED-FIXTURE.*öffnen/ }).click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  await expect(note).toHaveValue("Alte Servernotiz");

  try {
    await page.locator("#syncBtn").click();
    await requested.promise;
    await note.fill("Bestätigte neue Notiz");
    await page.locator("#saveBtn").click();
    await expect(page.getByText("Entscheidung gespeichert.", { exact: true })).toBeVisible();
  } finally {
    release.resolve();
  }

  await expect(page.locator("#fProject")).toHaveText("Aktualisierte Projektbeschreibung");
  await expect(note).toHaveValue("Bestätigte neue Notiz");
});

test("eine verzögerte Speicherbestätigung bewahrt den neueren synchronisierten Fallstand", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const initial = {
    id: "UPDATED-FIXTURE",
    municipality: "Aarau",
    description: "Ursprüngliche Projektbeschreibung",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    note: "Alte Notiz",
    assignee: "Team",
    isRead: true,
    updatedAt: "2026-06-25T10:00:00.000Z"
  };
  const newer = {
    ...initial,
    note: "Neuere Entscheidung",
    description: "Berichtigte Projektbeschreibung",
    updatedAt: "2026-06-25T10:03:00.000Z"
  };
  let synchronized = false;
  const writing = Promise.withResolvers();
  const releaseWrite = Promise.withResolvers();
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [synchronized ? newer : initial] } }));
  await page.route("**/api/applications/UPDATED-FIXTURE", async (route) => {
    if (route.request().method() !== "PATCH") return route.fulfill({ json: synchronized ? newer : initial });
    const changes = route.request().postDataJSON();
    writing.resolve();
    await releaseWrite.promise;
    return route.fulfill({ json: { ...initial, ...changes, updatedAt: "2026-06-25T10:02:00.000Z" } });
  });
  await page.route("**/api/applications/UPDATED-FIXTURE/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/sync", (route) => {
    synchronized = true;
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await page.getByRole("button", { name: /Fall UPDATED-FIXTURE.*öffnen/ }).click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  const project = page.locator("#fProject");
  await expect(note).toHaveValue("Alte Notiz");
  try {
    await note.fill("Erste Entscheidung");
    await page.locator("#saveBtn").click();
    await writing.promise;
    await page.locator("#syncBtn").click();
    await expect(project).toHaveText("Berichtigte Projektbeschreibung");
  } finally {
    releaseWrite.resolve();
  }
  await expect(page.locator("#toast")).toContainText("Neuerer Fallstand bleibt sichtbar");
  await expect(project).toHaveText("Berichtigte Projektbeschreibung");
  await expect(note).toHaveValue("Neuere Entscheidung");
});

test("spät geladene alte Details überschreiben keine inzwischen korrigierte Publikation", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const initial = {
    id: "READ-FIXTURE",
    municipality: "Aarau",
    description: "Vorherige Publikation",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    note: "Vorherige Notiz",
    isRead: true,
    updatedAt: "2026-06-25T10:00:00.000Z"
  };
  const newer = {
    ...initial,
    description: "Korrigierte Publikation aus dem Abgleich",
    note: "Neuere Notiz",
    updatedAt: "2026-06-25T10:03:00.000Z"
  };
  const oldDetailRequested = Promise.withResolvers();
  const releaseOldDetail = Promise.withResolvers();
  let synchronized = false;
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [synchronized ? newer : initial] } }));
  await page.route("**/api/applications/READ-FIXTURE", async (route) => {
    oldDetailRequested.resolve();
    await releaseOldDetail.promise;
    return route.fulfill({ json: {
      ...initial, description: "Verspätete alte Details", updatedAt: "2026-06-25T10:02:00.000Z"
    } });
  });
  await page.route("**/api/applications/READ-FIXTURE/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/sync", (route) => {
    synchronized = true;
    return route.fulfill({ json: {} });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const project = page.locator("#fProject");
  let response;
  try {
    await page.getByRole("button", { name: /Fall READ-FIXTURE.*öffnen/ }).click();
    await oldDetailRequested.promise;
    await page.locator("#syncBtn").click();
    await expect(project).toHaveText("Korrigierte Publikation aus dem Abgleich");
    response = page.waitForResponse("**/api/applications/READ-FIXTURE");
  } finally {
    releaseOldDetail.resolve();
  }
  await (await response).finished();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(project).toHaveText("Korrigierte Publikation aus dem Abgleich");
  await expect(page.getByRole("textbox", { name: "Interne Notiz" })).toHaveValue("Neuere Notiz");
});
