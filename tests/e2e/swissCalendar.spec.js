import { expect, test } from "@playwright/test";
import { E2E_WEB_SERVER_ENV } from "../../playwright.config.js";

for (const timezoneId of ["Europe/Zurich", "America/Los_Angeles", "Asia/Tokyo"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });

    test("publiziertes Datum und internes Prüfdatum folgen demselben Schweizer Kalendertag", async ({ page, baseURL }) => {
      const localOrigin = new URL(baseURL).origin;
      await page.route("**/*", (route) => new URL(route.request().url()).origin === localOrigin
        ? route.fallback()
        : route.abort());
      // It is already 26 October in Zurich but still 25 October in Los Angeles.
      await page.clock.setFixedTime(new Date("2026-10-25T23:30:00Z"));
      const fixtures = [
        { id: "TZ-RECENT", publicationDate: "2026-10-12" },
        { id: "TZ-OLDER", publicationDate: "2026-10-11" }
      ].map((record) => ({
        ...record, municipality: "Baden", address: "Fiktiver Testweg",
        description: "Synthetischer Prüfdatensatz", workflowStatus: "new",
        reconciliationStatus: "municipality-only"
      }));
      await page.route("**/api/applications", (route) => route.fulfill({ json: { items: fixtures } }));

      await page.goto("/");
      await page.locator("#loginUsername").fill("master");
      await page.locator("#loginPassword").fill(E2E_WEB_SERVER_ENV.MASTER_ACCOUNT_PASSWORD);
      await page.locator("#loginButton").click();

      const recent = page.locator('tr[data-id="TZ-RECENT"]');
      const older = page.locator('tr[data-id="TZ-OLDER"]');
      await expect(recent.locator(".cell-app-meta")).toContainText("Publiziert 12.10.2026");
      await expect(recent.locator(".cell-due")).toHaveText("26.10.2026");
      await expect(recent.locator(".cell-due-meta")).toHaveText("heute fällig");
      await expect(older).toHaveCount(0);
      await page.getByRole("button", { name: /Mehr anzeigen/ }).click();
      await expect(older.locator(".cell-app-meta")).toContainText("Publiziert 11.10.2026");
    });
  });
}
