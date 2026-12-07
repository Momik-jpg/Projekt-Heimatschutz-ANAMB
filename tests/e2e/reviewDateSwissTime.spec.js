import { expect, test } from "@playwright/test";

test.use({ timezoneId: "America/Los_Angeles" });

test("interne Prüfung nutzt den Zürcher Publikationstag, getrennt von belegter Frist", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const item = {
    id: "QA-CIVIL-DATE", municipality: "Aarau", address: "Fiktiver Weg 9",
    description: "Fiktive Werkstatt", workflowStatus: "new", isRead: true,
    publicationDate: "2026-07-14T22:30:00Z", deadlineDate: "2026-08-08",
    deadlineProvenance: "explicit", reconciliationStatus: "municipality-only"
  };
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [item] } }));
  await page.route("**/api/applications/QA-CIVIL-DATE", (route) => route.fulfill({
    json: { ...item, address: "Fiktiver Detailweg 19" }
  }));
  await page.route("**/api/applications/QA-CIVIL-DATE/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.clock.setFixedTime(new Date("2026-07-29T08:00:00Z"));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const row = page.locator('#tbody tr[data-id="QA-CIVIL-DATE"]');
  await expect(row).toContainText("15.07.2026");
  await expect(row.locator(".cell-due")).toHaveText("29.07.2026");
  await expect(row).toContainText("heute fällig");
  await row.getByRole("button", { name: /Fall QA-CIVIL-DATE.*öffnen/ }).click();
  await expect(page.locator("#fAddr")).toHaveText("Fiktiver Detailweg 19");
  await expect(page.locator("#fDue")).toContainText("29.07.2026");
  await expect(page.getByText("Frist laut Datensatz: 08.08.2026")).toBeVisible();
});
