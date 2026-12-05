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
