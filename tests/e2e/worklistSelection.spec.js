import { expect, test } from "@playwright/test";

const note = "Fiktiver Entwurf bleibt beim ausgewählten Baugesuch.";

async function openFixture(page, daysAgo) {
  const published = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  const deadline = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const entry = {
    id: "demo-selection", municipality: "Baden", address: "Beispielweg 12", projectType: "Umbau",
    publicationDate: published, deadlineDate: deadline, workflowStatus: "new",
    reconciliationStatus: "municipality-only", isRead: true
  };
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [entry] } }));
  await page.route("**/api/applications/demo-selection", (route) => route.fulfill({ json: entry }));
  await page.route("**/api/applications/demo-selection/comments", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/agis/features**", (route) => route.abort());
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  if (daysAgo > 14) await page.locator("[data-show-older]").click();

  const row = page.locator("[data-open-application='demo-selection']");
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/demo-selection")),
    row.click()
  ]);
  await expect(page.locator("#detailHelper")).toContainText("demo-selection");
  await page.locator(".team summary").click();
  await page.locator("#fNote").fill(note);
  return row;
}

test("Filter machen sichtbar, dass der geöffnete Fall gerade nicht in der Liste steht", async ({ page }) => {
  const row = await openFixture(page, 1);
  const search = page.locator("#fltSearch");
  const notice = page.locator("#detailFilterNotice");
  await search.fill("kein solches Baugesuch");
  await expect(row).toHaveCount(0);
  await expect(notice).toHaveText("Das ausgewählte Baugesuch ist in der Liste ausgeblendet.");
  await expect(page.locator("#fNote")).toHaveValue(note);
  await search.fill("");
  await expect(row).toBeVisible();
  await expect(notice).toHaveText("");
  await expect(page.locator("#fNote")).toHaveValue(note);
});

test("Die Meldung unterscheidet einen ausgeblendeten älteren Fall von der sichtbaren Auswahl", async ({ page }) => {
  const row = await openFixture(page, 20);
  const notice = page.locator("#detailFilterNotice");
  await page.locator("[data-show-older]").click();
  await expect(row).toHaveCount(0);
  await expect(notice).toContainText("ausgeblendet");
  await expect(page.locator("#fNote")).toHaveValue(note);
  await page.locator("[data-show-older]").click();
  await expect(row).toBeVisible();
  await expect(notice).toHaveText("");
});
