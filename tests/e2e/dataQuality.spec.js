import { test, expect } from "@playwright/test";

const MASTER = { username: "master", password: "E2ETestMaster123!" };

async function loginAndRevealApplications(page) {
  await page.route("**/api/applications/*/read", (route) => route.abort());
  await page.goto("/");
  await page.locator("#loginUsername").fill(MASTER.username);
  await page.locator("#loginPassword").fill(MASTER.password);
  await page.locator("#loginButton").click();
  await expect(page.locator("#appShell")).toBeVisible();

  await page.locator("#tbody tr[data-id], #tbody [data-show-older]").first().waitFor({ state: "visible" });
  const showOlder = page.locator("[data-show-older]");
  if (await showOlder.isVisible()) await showOlder.click();
}

test("Datenprüfung behauptet bei unbestätigter Provenienz keine Vollständigkeit", async ({ page }) => {
  await loginAndRevealApplications(page);

  const openButton = page.locator("#tbody [data-open-application]").first();
  await expect(openButton).toBeVisible();
  await openButton.click();

  await expect(page.locator("#aiMeta")).toContainText("Automatische Datenprüfung");
  await expect(page.locator("#aiMeta")).not.toContainText("KI-Datenprüfung");
  await expect(page.locator("#aiMeta")).not.toContainText("Vollständig");
  await expect(page.locator("#aiMeta")).toContainText(/Frist.*unbestätigt|Frist.*fehlt/i);
});

test("Fallzeilen haben eine tastaturbedienbare primäre Aktion", async ({ page }) => {
  await loginAndRevealApplications(page);

  const firstRow = page.locator("#tbody tr[data-id]").first();
  const openButton = firstRow.locator("[data-open-application]");
  await expect(openButton).toHaveRole("button");
  await expect(openButton).toHaveAccessibleName(/Fall .* öffnen/);

  await openButton.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#detailBody")).toBeVisible();
});

test("Kartenbibliotheken sind lokal und OSM-Kacheln laden automatisch beim Öffnen", async ({ page }) => {
  const requestedUrls = [];
  page.on("request", (request) => requestedUrls.push(request.url()));
  await loginAndRevealApplications(page);

  await page.locator("#tbody [data-open-application]").first().click();

  // Kartenbibliotheken (Leaflet/proj4) werden lokal ausgeliefert, nicht von einem CDN.
  expect(requestedUrls.some((url) => /unpkg\.com|cdnjs\.cloudflare\.com/.test(url))).toBe(false);

  // OSM-Kacheln laden automatisch beim Öffnen eines Falls (kein manueller Klick nötig).
  await expect.poll(() => requestedUrls.some((url) => /tile\.openstreetmap\.org/.test(url))).toBe(true);
});

test("Internes Prüfdatum und Fristangabe bleiben bei unterschiedlicher Herkunft getrennt", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-10T12:00:00Z"));
  const base = {
    municipality: "Aarau",
    title: "Synthetischer Prüffall",
    publicationDate: "2026-06-01",
    address: "Teststrasse 1",
    protectionStatus: "manual-review",
    workflowStatus: "new",
    sourceUrl: "https://example.invalid/publikation",
    isRead: true
  };
  const cases = [
    { ...base, id: "FIXTURE-EXPLICIT", deadlineDate: "2026-07-01", deadlineProvenance: "explicit" },
    { ...base, id: "FIXTURE-DERIVED", deadlineDate: "2026-06-20", deadlineProvenance: "derived-rule" },
    { ...base, id: "FIXTURE-MISSING", deadlineDate: "", deadlineProvenance: "missing" }
  ];

  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: cases } }));
  for (const item of cases) {
    await page.route(`**/api/applications/${item.id}`, (route) => route.fulfill({ json: item }));
    await page.route(`**/api/applications/${item.id}/comments`, (route) => route.fulfill({ json: { items: [] } }));
  }
  await page.route("**/api/agis/**", (route) => route.abort());
  await loginAndRevealApplications(page);

  const sort = page.getByRole("button", { name: "Prüfdatum", exact: true });
  await expect(sort).toHaveAccessibleDescription(/14 Tage ab Publikation.*amtlichen Publikation/);
  await expect(page.locator("#worklistDateHint")).toBeVisible();
  await expect(page.locator('tr[data-id="FIXTURE-EXPLICIT"] .cell-due')).toHaveText("15.06.2026");
  const detail = page.locator("#detailBody");
  const deadline = detail.locator("#dueBadge");
  for (const [id, text] of [
    ["EXPLICIT", "Frist laut Datensatz: 01.07.2026"],
    ["DERIVED", "Frist im Datensatz unbestätigt"],
    ["MISSING", "Keine Frist im Datensatz"]
  ]) {
    await page.locator(`tr[data-id="FIXTURE-${id}"] [data-open-application]`).click();
    await expect(detail.getByText("Internes Prüfdatum", { exact: true })).toBeVisible();
    await expect(detail.locator("#fDue")).toContainText("15.06.2026");
    await expect(deadline).toHaveText(text);
    await expect(deadline).not.toContainText("in 5 Tagen");
    await expect(detail.getByText("Frist in der amtlichen Publikation prüfen.", { exact: true })).toBeVisible();
  }
});
