import { expect, test } from "@playwright/test";

for (const scenario of ["stays visible", "moves to older publications", "is removed"]) {
  test(`Die Arbeitsliste behält ihren Tastaturfokus nach einem Sync: ${scenario}`, async ({ page }) => {
    await page.route(/^https:\/\//, (route) => route.abort());
    await page.clock.setFixedTime(new Date("2026-06-23T12:00:00Z"));
    const initial = {
      id: "REFRESH-FOCUS",
      municipality: "Aarau",
      description: "Fiktiver Fall für den Tastaturtest",
      publicationDate: "2026-06-20",
      workflowStatus: "new",
      isRead: true
    };
    const refreshed = [{ ...initial, id: "REFRESH-NEW" }];
    if (scenario !== "is removed") {
      refreshed.push({
        ...initial,
        publicationDate: scenario === "moves to older publications" ? "2026-06-04" : initial.publicationDate
      });
    }
    let syncing = false;
    const requested = Promise.withResolvers();
    const release = Promise.withResolvers();
    await page.route("**/api/applications", async (route) => {
      if (!syncing) return route.fulfill({ json: { items: [initial] } });
      requested.resolve();
      await release.promise;
      return route.fulfill({ json: { items: refreshed } });
    });
    await page.route("**/api/sync", (route) => {
      syncing = true;
      return route.fulfill({ json: {} });
    });

    await page.goto("/");
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill("E2ETestMaster123!");
    await page.locator("#loginButton").click();
    const openCase = page.getByRole("button", { name: /Fall REFRESH-FOCUS.*öffnen/ });
    await expect(openCase).toBeVisible();
    try {
      await page.locator("#syncBtn").click();
      await requested.promise;
      await openCase.focus();
      await expect(openCase).toBeFocused();
    } finally {
      release.resolve();
    }

    await expect(page.getByRole("button", { name: /Fall REFRESH-NEW.*öffnen/ })).toBeVisible();
    const expected = scenario === "stays visible" ? openCase
      : scenario === "moves to older publications" ? page.locator("[data-show-older]")
        : page.locator("#fltSearch");
    await expect(expected).toBeFocused({ timeout: 1500 });
  });
}
