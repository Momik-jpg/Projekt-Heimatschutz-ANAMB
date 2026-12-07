import { expect, test } from "@playwright/test";

test("Eine alte Publikation mit belegtem späterem Datum bleibt auswählbar", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const shared = {
    municipality: "Aarau", address: "Fiktiver Weg 7", projectType: "Umbau",
    workflowStatus: "new", reconciliationStatus: "municipality-only"
  };
  await page.route("**/api/applications", (route) => route.fulfill({
    json: { items: [
      { ...shared, id: "fixture-open", publicationDate: "2026-12-05",
        deadlineDate: "2027-01-21", deadlineProvenance: "explicit" },
      { ...shared, id: "fixture-inferred", publicationDate: "2026-12-05",
        deadlineDate: "2027-01-21", deadlineProvenance: "derived-rule" },
      { ...shared, id: "fixture-recent", publicationDate: "2027-01-18",
        deadlineDate: "2027-01-31", deadlineProvenance: "explicit" }
    ] }
  }));

  await page.clock.setFixedTime(new Date("2027-01-21T22:59:00.000Z"));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const row = (id) => page.locator(`#tbody tr[data-id="${id}"]`);
  const older = page.getByRole("button", { name: /Mehr anzeigen/ });
  await expect(row("fixture-recent")).toBeVisible();
  await older.click();
  await expect(row("fixture-open")).toBeVisible();
  await expect(row("fixture-inferred")).toHaveCount(0);

  await page.clock.setFixedTime(new Date("2027-01-21T23:00:00.000Z"));
  // Typing forces the actual worklist to recalculate eligibility.
  await page.locator("#fltSearch").fill("Fiktiver");
  await expect(row("fixture-recent")).toBeVisible();
  await expect(row("fixture-open")).toHaveCount(0);
});
