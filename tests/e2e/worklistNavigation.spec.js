import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const origin = "http://heimatschutz-preview.invalid";
const staticRoot = new URL("../../public/", import.meta.url);
const applications = [
  { id: "BEISPIEL-1", municipality: "Beispielort", publicationDate: "2026-02-06", protectionStatus: "no-hit", isRead: true },
  { id: "BEISPIEL-2", municipality: "Beispielort", publicationDate: "2026-02-07", protectionStatus: "protected-zone", isRead: true }
];

async function showWorklist(page) {
  const responses = {
    "/api/auth/config": {},
    "/api/auth/session": { authenticated: true, user: { displayName: "Beispielperson", role: "Master" } },
    "/api/dashboard": {},
    "/api/applications": { items: applications },
    "/api/admin/municipality-sources": {},
    "/api/admin/registration-keys": {},
    "/api/admin/users": {},
    "/api/admin/sync-settings": {}
  };
  await page.clock.setFixedTime(new Date("2026-02-08T12:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
    if (Object.hasOwn(responses, url.pathname)) return route.fulfill({ json: responses[url.pathname] });
    if (url.pathname === "/" || /^\/(?:css|js|vendor|fonts)\//.test(url.pathname)
      || /^\/(?:favicon\.svg|wappen\.svg|fonts\.css)$/.test(url.pathname)) {
      const path = new URL(url.pathname === "/" ? "index.html" : `.${url.pathname}`, staticRoot);
      return route.fulfill({ path: fileURLToPath(path) });
    }
    return route.abort();
  });
  await page.goto(origin);
  await expect(page.locator("#tbody tr[data-id]")).toHaveCount(2);
}

test("Haupt- und Verwaltungsnavigation benennen den jeweils sichtbaren Bereich", async ({ page }) => {
  await showWorklist(page);
  const primary = page.getByRole("navigation", { name: "Hauptbereiche" });
  const work = primary.getByRole("button", { name: /Arbeitsliste/ });
  const admin = primary.getByRole("button", { name: "Verwaltung" });
  await expect(work).toHaveAttribute("aria-current", "page", { timeout: 1500 });
  await admin.press("Enter");
  await expect(admin).toBeFocused();
  await expect(admin).toHaveAttribute("aria-current", "page");
  await expect(work).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Verwaltung", exact: true })).toBeVisible();

  const secondary = page.getByRole("navigation", { name: "Verwaltungsbereiche" });
  const sources = secondary.getByRole("button", { name: /Gemeindequellen/ });
  const sync = secondary.getByRole("button", { name: /Import & Sync/ });
  await expect(sources).toHaveAttribute("aria-current", "true");
  await sync.press("Space");
  await expect(sync).toBeFocused();
  await expect(sync).toHaveAttribute("aria-current", "true");
  await expect(sources).not.toHaveAttribute("aria-current", "true");
  await expect(page.locator("#pane-import")).toBeVisible();
  await expect(page.locator("#pane-sources")).toBeHidden();

  await work.press("Enter");
  await expect(work).toBeFocused();
  await expect(work).toHaveAttribute("aria-current", "page");
  await expect(admin).not.toHaveAttribute("aria-current", "page");
  await expect(page.locator("#view-work")).toBeVisible();
  await expect(page.locator("#view-admin")).toBeHidden();
});
