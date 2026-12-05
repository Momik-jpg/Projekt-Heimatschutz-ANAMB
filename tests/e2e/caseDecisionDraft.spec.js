import { expect, test } from "@playwright/test";

test("Entscheidungsentwürfe bleiben beim Fallwechsel getrennt und verschwinden bei Abmeldung", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const defaults = { municipality: "Aarau", publicationDate: "2026-06-23", workflowStatus: "new", isRead: true };
  const cases = ["A", "B"].map((name) => ({
    ...defaults,
    id: "DRAFT-" + name,
    description: "Synthetisches Gesuch " + name,
    note: "Ausgangsnotiz " + name,
    assignee: "Team " + name
  }));
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: cases } }));
  for (const item of cases) {
    await page.route("**/api/applications/" + item.id, (route) => route.fulfill({ json: item }));
    await page.route("**/api/applications/" + item.id + "/comments", (route) => route.fulfill({ json: { items: [] } }));
  }

  async function login() {
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill("E2ETestMaster123!");
    await page.locator("#loginButton").click();
  }

  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  const caseA = page.getByRole("button", { name: /Fall DRAFT-A.*öffnen/ });
  const caseB = page.getByRole("button", { name: /Fall DRAFT-B.*öffnen/ });
  await page.goto("/");
  await login();
  await caseA.click();
  await expect(note).toHaveValue("Ausgangsnotiz A");
  await note.fill("Interner Entwurf A");

  await caseB.click();
  await expect(note).toHaveValue("Ausgangsnotiz B");
  await note.fill("Interner Entwurf B");

  await caseA.click();
  await expect(note).toHaveValue("Interner Entwurf A");
  await caseB.click();
  await expect(note).toHaveValue("Interner Entwurf B");

  await page.locator("#logoutButton").click();
  await expect(page.locator("#loginUsername")).toBeVisible();
  await login();
  await caseA.click();
  await expect(note).toHaveValue("Ausgangsnotiz A");
});
