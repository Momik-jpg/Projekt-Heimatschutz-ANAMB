import { expect, test } from "@playwright/test";

test("Ein herausgefilterter offener Fall bleibt als solcher erkennbar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const item = {
    id: "FILTER-FIXTURE",
    municipality: "Aarau",
    address: "Synthetische Teststrasse 1",
    description: "Synthetisches Baugesuch",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    note: "Gespeicherte Ausgangsnotiz",
    isRead: true
  };
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [item] } }));
  await page.route("**/api/applications/FILTER-FIXTURE", (route) => route.fulfill({ json: item }));
  await page.route("**/api/applications/FILTER-FIXTURE/comments", (route) => route.fulfill({ json: { items: [] } }));

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const opener = page.getByRole("button", { name: /Fall FILTER-FIXTURE.*öffnen/ });
  await opener.click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  const filter = page.locator("#fltSearch");
  await expect(note).toHaveValue("Gespeicherte Ausgangsnotiz");
  await note.fill("Noch nicht gespeichert");

  await filter.fill("Nicht vorhandener Ort");
  await expect(opener).toHaveCount(0);
  const hint = page.getByText("Dieser Fall ist in der aktuellen Liste ausgeblendet.", { exact: true });
  await expect(hint).toBeVisible();
  await expect(hint).toHaveRole("status");
  await expect(note).toHaveValue("Noch nicht gespeichert");

  await filter.clear();
  await expect(opener).toBeVisible();
  await expect(hint).toHaveCount(0);
  await expect(note).toHaveValue("Noch nicht gespeichert");
});

test("Die Filter-Rücksetzung verlässt auch den leeren Wichtig-Reiter", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [{
    id: "RESET-TAB", municipality: "Aarau", publicationDate: "2026-06-24",
    workflowStatus: "new", protectionStatus: "no-hit", isRead: true
  }] } }));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await page.locator(".tab[data-tab=important]").click();
  await page.locator("[data-reset-empty]").click();

  await expect(page.locator(".tab[data-tab=all]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Fall RESET-TAB.*öffnen/ })).toBeVisible();
  await expect(page.locator("#fltSearch")).toBeFocused();
});

test("Ein Reiterwechsel behält den offenen Fall und seinen ungespeicherten Entwurf", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const item = {
    id: "TAB-DRAFT", municipality: "Aarau", publicationDate: "2026-06-24",
    workflowStatus: "new", protectionStatus: "no-hit", note: "Original", isRead: true
  };
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [item] } }));
  await page.route("**/api/applications/TAB-DRAFT", (route) => route.fulfill({ json: item }));
  await page.route("**/api/applications/TAB-DRAFT/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await page.getByRole("button", { name: /Fall TAB-DRAFT.*öffnen/ }).click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  await note.fill("Entwurf");
  await page.locator(".tab[data-tab=important]").click();

  await expect(note).toHaveValue("Entwurf");
  await expect(page.getByText("Dieser Fall ist in der aktuellen Liste ausgeblendet.")).toBeVisible();
});
