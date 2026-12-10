import { test, expect } from "@playwright/test";

test("Tastaturfokus folgt einem geöffneten Fall und bleibt beim Aufklappen älterer Publikationen", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-23T12:00:00Z"));
  const base = {
    municipality: "Aarau",
    description: "Synthetischer Prüffall",
    workflowStatus: "new",
    isRead: true
  };
  const items = [
    {
      ...base,
      id: "FOCUS-RECENT",
      publicationDate: "2026-06-20",
      sourceUrl: "https://amtsblatt.ag.ch/publikationen/"
    },
    { ...base, id: "FOCUS-OLDER", publicationDate: "2026-06-01" }
  ];
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items } }));
  for (const item of items) {
    await page.route(`**/api/applications/${item.id}`, (route) => route.fulfill({ json: item }));
    await page.route(`**/api/applications/${item.id}/comments`, (route) => route.fulfill({ json: { items: [] } }));
  }

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await expect(page.locator("#appShell")).toBeVisible();

  const disclosure = page.locator("[data-show-older]");
  const olderCase = page.getByRole("button", { name: /Fall FOCUS-OLDER.*öffnen/ });
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect(disclosure).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(olderCase).toBeFocused();

  await page.keyboard.press("Space");
  const heading = page.getByRole("heading", { name: "Prüfung", exact: true });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleDescription(/FOCUS-OLDER.*Aarau/);
  await page.keyboard.press("Tab");
  await expect(page.locator("#nextOpen")).toBeFocused();

  const recentCase = page.getByRole("button", { name: /Fall FOCUS-RECENT.*öffnen/ });
  await recentCase.focus();
  await page.keyboard.press("Enter");
  await expect(heading).toBeFocused();
  const source = page.locator("#sourceLink");
  await expect(source).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator("#nextOpen")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(source).toBeFocused();

  await recentCase.click();
  await expect(page.locator("#detailHelper")).toContainText("FOCUS-RECENT");
  await expect(heading).not.toBeFocused();
});
