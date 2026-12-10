import { test, expect } from "@playwright/test";

const MASTER = { username: "master", password: "E2ETestMaster123!" };

async function loginAsMaster(page, { openPage = true } = {}) {
  if (openPage) await page.goto("/");
  await expect(page.locator("#loginUsername")).toBeVisible();
  await page.locator("#loginUsername").fill(MASTER.username);
  await page.locator("#loginPassword").fill(MASTER.password);
  await page.locator("#loginButton").click();
  await expect(page.locator("#appShell")).toBeVisible();
}

async function revealOlderRowsIfNeeded(page) {
  await page.locator("#tbody tr[data-id], #tbody [data-show-older]").first().waitFor({ state: "visible" });
  const showOlder = page.locator("[data-show-older]");
  if (await showOlder.isVisible()) await showOlder.click();
}

test("Login: Formular sichtbar und Master-Login funktioniert", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#authShell")).toBeVisible();
  await expect(page.locator("#loginForm")).toBeVisible();

  await loginAsMaster(page, { openPage: false });
  await revealOlderRowsIfNeeded(page);

  await expect(page.locator("#authShell")).toBeHidden();
  await expect(page.locator("#sessionUserRole")).toContainText("Master");
});

test("Arbeitsliste: Fälle und Tabs werden geladen", async ({ page }) => {
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);

  // Demo-Daten erzeugen mindestens eine Zeile
  const firstRow = page.locator("#tbody tr[data-id]").first();
  await expect(firstRow).toBeVisible();
  await expect(firstRow).toHaveClass(/unread/);
  await expect(page.locator("#tbody tr.selected")).toHaveCount(0);
  await expect(page.locator("#detailEmpty")).toBeVisible();
  await expect(firstRow.locator(".unread-dot")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#resultCount")).toContainText("Baugesuch");
  const totalCount = ((await page.locator("#resultCount").textContent()) ?? "").trim();
  // Nur die beiden fachlichen Hauptreiter bleiben bestehen.
  await expect(page.locator('button.tab[data-tab="all"]')).toBeVisible();
  await expect(page.locator('button.tab[data-tab="important"]')).toBeVisible();
  await expect(page.locator('button.tab[data-tab="manual"]')).toHaveCount(0);
  await expect(page.locator('button.tab[data-tab="archive"]')).toHaveCount(0);

  const regionButtons = page.locator("button.region-filter");
  await expect(regionButtons).toHaveCount(4);
  await page.locator('button.region-filter[data-region="Berner Aargau"]').click();
  await page.locator('button.region-filter[data-region="Baden"]').click();
  await expect(page.locator('button.region-filter[aria-pressed="true"]')).toHaveCount(2);

  await page.locator('button.region-filter[data-region="Berner Aargau"]').click();
  await page.locator('button.region-filter[data-region="Baden"]').click();
  await expect(page.locator('button.region-filter[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator("#resultCount")).toHaveText(totalCount);
});

test("Arbeitsliste: Tastatur sortiert Spalten und meldet die Sortierrichtung", async ({ page }) => {
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);

  const columns = page.locator("#view-work th[aria-sort]");
  const municipality = page.getByRole("button", { name: "Gemeinde", exact: true });
  const reviewDate = page.getByRole("button", { name: "Internes Prüfdatum", exact: true });

  await expect(columns).toHaveCount(0);
  await municipality.focus();
  await page.keyboard.press("Enter");
  await expect(columns).toHaveCount(1);
  await expect(columns).toHaveAttribute("data-sort", "municipality");
  await expect(columns).toHaveAttribute("aria-sort", "ascending");
  await expect(municipality).toBeFocused();
  await page.keyboard.press("Space");
  await expect(columns).toHaveAttribute("aria-sort", "descending");

  await reviewDate.focus();
  await page.keyboard.press("Enter");
  await expect(columns).toHaveCount(1);
  await expect(columns).toHaveAttribute("data-sort", "dueDays");
  await expect(columns).toHaveAttribute("aria-sort", "ascending");
});

test("Detail: Bauvorhaben-Feld zeigt sauberen Text (Regressionsschutz)", async ({ page }) => {
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);

  // AGIS-Live-Abfrage (an ag.ch) für den Test neutralisieren – das Bauvorhaben-Feld
  // wird unabhängig davon synchron gesetzt.
  await page.route("**/api/agis/features**", (route) => route.abort());

  const firstRow = page.locator("#tbody tr[data-id]").first();
  await firstRow.locator("[data-open-application]").click();
  await expect(page.locator("#detailBody")).toBeVisible();
  await expect(firstRow).not.toHaveClass(/unread/);

  const project = page.locator("#fProject");
  await expect(project).toBeVisible();
  const text = ((await project.textContent()) ?? "").trim();

  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toBe("–");
  // Regressionsschutz für den Bauvorhaben-Fix: kein roher Mischtext / HTML
  expect(text).not.toMatch(/Bauherr|Bauplatz|Grundeigent|Projektverfasser|<[a-z/]/i);
  await expect(page.locator("#projectScale")).toContainText(/Klein|Mittel|Gross|Nicht klassiert/);
  await expect(page.locator("#sourceLink")).toHaveAttribute("href", /^https?:\/\//);
  await expect(page.locator("#sourceEvidenceCard")).toBeVisible();
  await expect(page.locator("#sourceEvidenceStatus")).toContainText(/Amtsblatt|Gemeindequelle/);
  await expect(page.locator("#sourceEvidenceCard .source-evidence-row").first()).toBeVisible();
});

test("Mobile: Arbeitsliste bleibt ohne horizontales Scrollen bedienbar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);

  const dimensions = await page.evaluate(() => {
    const shell = document.querySelector(".list-panel .table-shell");
    const list = document.querySelector(".list-panel");
    const detail = document.querySelector(".detail-panel");
    return {
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      tableWidth: shell.scrollWidth,
      tableViewport: shell.clientWidth,
      detailDistance: detail.getBoundingClientRect().top - list.getBoundingClientRect().top
    };
  });

  expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.tableWidth).toBeLessThanOrEqual(dimensions.tableViewport + 1);
  expect(dimensions.detailDistance).toBeLessThan(1800);
});

test("Verwaltung: Master sieht Gemeindequellen", async ({ page }) => {
  await loginAsMaster(page);

  await page.locator('button.nav-item[data-view="admin"]').click();
  await expect(page.locator("#view-admin")).toBeVisible();
  await expect(page.locator('button.rail-item[data-pane="sources"]')).toBeVisible();
  await expect(page.locator("#view-admin h1")).toContainText("Verwaltung");
});

test("Verwaltung: Konten-Liste bietet Sperren und Löschen", async ({ page }) => {
  await loginAsMaster(page);

  await page.locator('button.nav-item[data-view="admin"]').click();
  await page.locator('button.rail-item[data-pane="keys"]').click();

  // Team-Konten zeigen Sperr- und Lösch-Aktionen (Master-/eigenes Konto nicht).
  await expect(page.locator("#keysBody [data-user-lock]").first()).toBeVisible();
  const deleteButton = page.locator("#keysBody [data-user-delete]").first();
  await expect(deleteButton).toBeVisible();
  await deleteButton.click();
  await expect(page.locator(".modal-msg")).toContainText("Kommentare");
  await expect(page.locator(".modal-msg")).toContainText("sperren");
  await page.locator('[data-modal="cancel"]').click();
});

test("Verwaltung: Gemeindequellen bleiben ohne Umlaute auffindbar", async ({ page }) => {
  await page.route("**/api/admin/municipality-sources", (route) => route.fulfill({
    json: {
      items: [],
      catalogItems: [
        { municipality: "Küttigen", primarySourceName: "Beispielportal", primarySourceOperator: "Region Ost" },
        { municipality: "Möhlin", primarySourceName: "Beispielportal", rationale: "Quelle prüfen" }
      ]
    }
  }));
  await loginAsMaster(page);
  await page.locator('button.nav-item[data-view="admin"]').click();
  const rows = page.locator("#srcBody tr").filter({ has: page.locator(".adm-name") });
  await expect(rows).toHaveCount(2);

  const search = page.getByRole("searchbox", { name: "Gemeindequellen durchsuchen" });
  await search.fill("Kuettigen portal");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Küttigen");
  await search.fill("mohlin prufen");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Möhlin");
  await search.fill("nichtvorhanden");
  await expect(rows).toHaveCount(0);
  await expect(page.getByText("Keine passenden Gemeindequellen.")).toBeVisible();
  await search.fill("   ");
  await expect(rows).toHaveCount(2);
});

test("Team-Austausch: jeder Fall behält seinen eigenen Kommentarentwurf", async ({ page }) => {
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);
  await page.route("**/api/agis/features**", (route) => route.abort());
  await page.route("**/api/applications/*/comments", (route) => route.fulfill({ json: { items: [] } }));

  const openButtons = page.locator("[data-open-application]");
  const firstId = await openButtons.first().getAttribute("data-open-application");
  const secondId = await openButtons.nth(1).getAttribute("data-open-application");
  expect(firstId).not.toBe(secondId);
  const first = page.locator(`[data-open-application="${firstId}"]`);
  const second = page.locator(`[data-open-application="${secondId}"]`);
  const comment = page.getByRole("textbox", { name: "Kommentar zum ausgewählten Baugesuch" });

  await first.click();
  await page.locator(".team summary").click();
  await comment.fill("Entwurf für das erste Baugesuch");
  await second.click();
  await expect(comment).toHaveValue("");
  await comment.fill("Entwurf für das zweite Baugesuch");
  await first.click();
  await expect(comment).toHaveValue("Entwurf für das erste Baugesuch");
  await second.click();
  await expect(comment).toHaveValue("Entwurf für das zweite Baugesuch");
});

test("spät geladene Falldetails lassen eine begonnene Notiz unverändert", async ({ page }) => {
  await loginAsMaster(page);
  await revealOlderRowsIfNeeded(page);
  await page.route("**/api/agis/features**", (route) => route.abort());

  const opener = page.locator("[data-open-application]").first();
  const id = await opener.getAttribute("data-open-application");
  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(`**/api/applications/${encodeURIComponent(id)}`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    requested.resolve();
    await release.promise;
    await route.fulfill({ response, json: { ...body, note: "Servernotiz", assignee: "Testteam aus Detailantwort" } });
  });

  try {
    await opener.click();
    await requested.promise;
    await page.getByRole("textbox", { name: "Interne Notiz" }).fill("Noch nicht gespeicherte Notiz");
  } finally {
    release.resolve();
  }
  await expect(page.getByRole("textbox", { name: "Zuständig" })).toHaveValue("Testteam aus Detailantwort");
  await expect(page.getByRole("textbox", { name: "Interne Notiz" })).toHaveValue("Noch nicht gespeicherte Notiz");
});
