import { expect, test } from "@playwright/test";

const filters = [
  { label: "Gemeinde", selector: "#fltMun", value: "Baden" },
  { label: "Schutzstatus", selector: "#fltProt", value: "protected-point" },
  { label: "Fallstatus", selector: "#fltWf", value: "under-review" }
];

for (const { label, selector, value } of filters) {
  test(`${label}: ältere passende Fälle sind ohne Zusatzschritt sichtbar`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin;
    await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
      ? route.fallback()
      : route.abort());
    await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
    const base = { description: "Synthetischer Prüffall", isRead: true, reconciliationStatus: "municipality-only" };
    const recent = { ...base, id: "FILTER-NEU", municipality: "Aarau", publicationDate: "2026-06-24",
      protectionStatus: "no-hit", workflowStatus: "new" };
    const older = { ...base, id: "FILTER-ALT", municipality: "Baden", publicationDate: "2026-06-05",
      protectionStatus: "protected-point", workflowStatus: "under-review", note: "Gespeicherte Beispielnotiz" };
    await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [recent, older] } }));
    await page.route("**/api/applications/FILTER-ALT", (route) => route.fulfill({ json: older }));
    await page.route("**/api/applications/FILTER-ALT/comments", (route) => route.fulfill({ json: { items: [] } }));

    await page.goto("/");
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill("E2ETestMaster123!");
    await page.locator("#loginButton").click();

    const filter = page.locator(selector);
    const oldRow = page.locator('#tbody tr[data-id="FILTER-ALT"]');
    const recentRow = page.locator('#tbody tr[data-id="FILTER-NEU"]');
    const disclosure = page.locator("[data-show-older]");
    await expect(recentRow).toBeVisible();
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(oldRow).toHaveCount(0);

    await filter.focus();
    await filter.selectOption(value);
    await expect(filter).toBeFocused();
    await expect(oldRow).toBeVisible();
    await expect(recentRow).toHaveCount(0);
    await expect(disclosure).toHaveCount(0);

    await oldRow.getByRole("button").click();
    const note = page.getByRole("textbox", { name: "Interne Notiz" });
    await expect(note).toHaveValue("Gespeicherte Beispielnotiz");
    await note.fill("Fiktive Änderung noch nicht speichern");

    await filter.selectOption("");
    await expect(oldRow).toHaveCount(0);
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(note).toHaveValue("Fiktive Änderung noch nicht speichern");

    await disclosure.click();
    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await filter.selectOption(value);
    await expect(oldRow).toBeVisible();
    await expect(oldRow).toHaveClass(/selected/);
    if (selector === "#fltMun") await page.locator("#resetFilters").click();
    else await filter.selectOption("");
    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await expect(oldRow).toBeVisible();
    await expect(note).toHaveValue("Fiktive Änderung noch nicht speichern");
  });
}
