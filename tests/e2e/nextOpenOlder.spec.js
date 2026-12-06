import { expect, test } from "@playwright/test";

test("Nächstes offenes macht einen ausgewählten älteren Fall in der Liste sichtbar", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const base = {
    municipality: "Aarau",
    description: "Synthetischer Prüffall",
    workflowStatus: "new",
    isRead: true
  };
  const items = [
    { ...base, id: "NEXT-RECENT", publicationDate: "2026-06-23" },
    { ...base, id: "NEXT-OLDER", publicationDate: "2026-06-01" }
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
  await page.getByRole("button", { name: /Fall NEXT-RECENT.*öffnen/ }).click();
  const disclosure = page.locator("[data-show-older]");
  const older = page.locator('tr[data-id="NEXT-OLDER"]');
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await expect(older).toHaveCount(0);

  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/NEXT-OLDER")),
    page.locator("#nextOpen").click()
  ]);
  await expect(page.locator("#detailHelper")).toContainText("NEXT-OLDER");
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect(older).toBeVisible();
  await expect(older).toHaveClass(/selected/);
  const hint = page.locator("#caseListHint");
  await expect(hint).toBeEmpty();
  await page.locator(".team summary").click();
  const draft = page.locator("#fNote");
  await draft.fill("Fiktiver Entwurf für den älteren Fall.");

  await disclosure.click();
  await expect(older).toHaveCount(0);
  await expect(hint).toHaveText("Dieser Fall ist unter «Mehr anzeigen» bei den älteren Publikationen.");
  await expect(draft).toHaveValue("Fiktiver Entwurf für den älteren Fall.");
  await disclosure.click();
  await expect(older).toBeVisible();
  await expect(hint).toBeEmpty();
  await expect(draft).toHaveValue("Fiktiver Entwurf für den älteren Fall.");
});
