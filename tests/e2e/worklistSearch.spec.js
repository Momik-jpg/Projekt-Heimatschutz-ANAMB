import { expect, test } from "@playwright/test";

test("Arbeitsliste findet Ort und Hausnummer über mehrere Felder", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const published = new Date().toISOString().slice(0, 10);
  await page.route("**/api/applications", (route) => route.fulfill({
    json: {
      items: [
        { id: "demo-101", municipality: "Würenlos", address: "Mühlestrasse 12", projectType: "Umbau" },
        { id: "demo-102", municipality: "Baden", address: "Mühlestrasse 12", projectType: "Umbau" },
        { id: "demo-103", municipality: "Würenlos", address: "Mühlestrasse 17", projectType: "Neubau" },
        { id: "demo-104", municipality: "Würenlos", address: "Mühlestrasse 112", projectType: "Umbau" },
        { id: "demo-105", municipality: "Würenlos", address: "Mühlestrasse 120", projectType: "Umbau" }
      ].map((item) => ({
        ...item, publicationDate: published, workflowStatus: "new", reconciliationStatus: "municipality-only"
      }))
    }
  }));

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const rows = page.locator("#tbody tr[data-id]");
  await expect(rows).toHaveCount(5);

  const search = page.locator("#fltSearch");
  await search.fill("  12   WURENLOS ");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "demo-101");
  await search.fill("WUERENLOS Muehlestraße 12");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "demo-101");
  await search.fill("Baden 17");
  await expect(page.getByText("Keine Baugesuche gefunden")).toBeVisible();
  await search.fill("");
  await expect(rows).toHaveCount(5);
});

test("Eine Suche zeigt auch ältere Treffer ohne die Listenansicht umzustellen", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const ago = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  await page.route("**/api/applications", (route) => route.fulfill({
    json: {
      items: [
        { id: "demo-recent", address: "Wiesenweg 2", publicationDate: ago(1) },
        { id: "demo-older", address: "Sonnenweg 3", publicationDate: ago(20) }
      ].map((item) => ({
        ...item, municipality: "Baden", projectType: "Umbau",
        workflowStatus: "new", reconciliationStatus: "municipality-only"
      }))
    }
  }));

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const rows = page.locator("#tbody tr[data-id]");
  const showOlder = page.getByRole("button", { name: /Mehr anzeigen/ });
  const search = page.locator("#fltSearch");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "demo-recent");
  await expect(showOlder).toBeVisible();
  await search.fill("Sonnenweg");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "demo-older");
  await expect(search).toBeFocused();
  await expect(showOlder).toBeHidden();
  await search.fill("");
  await expect(rows).toHaveCount(1);
  await expect(showOlder).toBeVisible();
  await showOlder.click();
  await expect(rows).toHaveCount(2);
  await search.fill("Wiesenweg");
  await expect(rows).toHaveCount(1);
  await search.fill("");
  await expect(rows).toHaveCount(2);
});

test("Nach null Treffern setzt Zurücksetzen den Fokus wieder in die Suche", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  await page.route("**/api/applications", (route) => route.fulfill({
    json: {
      items: [{
        id: "demo-search-reset", municipality: "Baden", address: "Birkenweg 4",
        projectType: "Umbau", publicationDate: new Date().toISOString().slice(0, 10),
        workflowStatus: "new", reconciliationStatus: "municipality-only"
      }]
    }
  }));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const search = page.locator("#fltSearch");
  const rows = page.locator("#tbody tr[data-id]");
  await expect(rows).toHaveCount(1);
  await search.fill("nicht vorhanden");
  const reset = page.locator("#tbody").getByRole("button", { name: "Filter zurücksetzen" });
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused({ timeout: 1200 });
  await page.keyboard.type("Birkenweg");
  await expect(rows.first()).toHaveAttribute("data-id", "demo-search-reset");
  await expect(page.getByRole("status").filter({ hasText: "1 Baugesuch" })).toHaveCount(1);
  await search.fill("nicht vorhanden");
  await expect(page.getByRole("status").filter({ hasText: "0 Baugesuche" })).toHaveCount(1);
});

test("Parzellensuche zeigt alle passenden Gesuche und ignoriert blosse Erwähnungen", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const published = new Date().toISOString().slice(0, 10);
  await page.route("**/api/applications", (route) => route.fulfill({
    json: {
      items: [
        { id: "parcel-first", municipality: "Baden", address: "Ahornweg 17", parcel: "7631, 8437" },
        { id: "parcel-second", municipality: "Würenlos", address: "Buchenweg 29", parcel: "7631" },
        { id: "parcel-address", municipality: "Baden", address: "Testweg 7631", parcel: "17631" },
        { id: "parcel-mentioned", municipality: "Baden", address: "Blumenweg 12", description: "Parzelle 7631 erwähnt" }
      ].map((item) => ({
        ...item, projectType: "Umbau", publicationDate: published,
        workflowStatus: "new", reconciliationStatus: "municipality-only"
      }))
    }
  }));

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const rows = page.locator("#tbody tr[data-id]");
  const search = page.locator("#fltSearch");
  await expect(rows).toHaveCount(4);
  await expect(search).toHaveAccessibleDescription(/Parzelle 1234/);
  await expect(search).toHaveAccessibleDescription(/Parzellen 1234 und 5678/);
  await search.fill("Parzelle 7631");
  await expect(rows).toHaveCount(2);
  await expect(page.locator('[data-id="parcel-first"]')).toBeVisible();
  await expect(page.locator('[data-id="parcel-second"]')).toBeVisible();
  await search.fill("Parzelle:7631");
  await expect(rows).toHaveCount(2);
  await search.fill("Baden Parzelle:7631, 8437");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "parcel-first");
  await expect(page.getByRole("status").filter({ hasText: "1 Baugesuch" })).toHaveCount(1);
  await search.fill("Parzellen 7631 und 8437");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "parcel-first");
  await search.fill("Baden Parzellen: 8437; 7631");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "parcel-first");
  await search.fill("Parzellen 7631 und 17");
  await expect(page.getByText("Keine Baugesuche gefunden")).toBeVisible();
  await search.fill("Parzelle:7631, 17631");
  await expect(page.getByText("Keine Baugesuche gefunden")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "0 Baugesuche" })).toHaveCount(1);
  await search.fill("Testweg 7631");
  await expect(rows.first()).toHaveAttribute("data-id", "parcel-address");
});

test("Schnellauswahl meldet den tatsächlich aktiven Filter nach Tastaturbedienung", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin
    ? route.fallback()
    : route.abort());
  const published = new Date().toISOString().slice(0, 10);
  await page.route("**/api/applications", (route) => route.fulfill({
    json: {
      items: [
        { id: "fixture-protected", protectionStatus: "protected-point" },
        { id: "fixture-no-hit", protectionStatus: "no-hit" }
      ].map((item) => ({
        ...item, municipality: "Baden", address: "Beispielweg 8", projectType: "Umbau",
        publicationDate: published, workflowStatus: "new", reconciliationStatus: "municipality-only"
      }))
    }
  }));
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();

  const filters = page.getByRole("navigation", { name: "Schnellauswahl" });
  const all = filters.getByRole("button", { name: /Arbeitsliste/ });
  const protection = filters.getByRole("button", { name: /Schutztreffer/ });
  const rows = page.locator("#tbody tr[data-id]");
  await expect(rows).toHaveCount(2);
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(protection).toHaveAttribute("aria-pressed", "false");

  await protection.focus();
  await page.keyboard.press("Enter");
  await expect(filters.getByRole("button", { name: /Schutztreffer/, pressed: true })).toBeFocused();
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", "fixture-protected");

  await all.focus();
  await page.keyboard.press("Space");
  await expect(filters.getByRole("button", { name: /Arbeitsliste/, pressed: true })).toBeFocused();
  await expect(protection).toHaveAttribute("aria-pressed", "false");
  await expect(rows).toHaveCount(2);
});
