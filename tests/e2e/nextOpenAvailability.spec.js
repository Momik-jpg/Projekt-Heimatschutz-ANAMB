import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const origin = "http://heimatschutz-preview.invalid";
const staticRoot = new URL("../../public/", import.meta.url);
const row = (id, workflowStatus) => ({
  id, workflowStatus, municipality: "Beispielort",
  publicationDate: "2026-12-06", protectionStatus: "no-hit", isRead: true
});

async function showWorklist(page, items) {
  const requested = [];
  const fixtures = {
    "/api/auth/config": {},
    "/api/auth/session": { authenticated: true, user: { displayName: "Beispielperson", role: "Master" } },
    "/api/dashboard": {},
    "/api/applications": { items }
  };
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
    if (Object.hasOwn(fixtures, url.pathname)) return route.fulfill({ json: fixtures[url.pathname] });
    if (/^\/api\/applications\/[A-Z]\/comments$/.test(url.pathname)) return route.fulfill({ json: { items: [] } });
    const detail = /^\/api\/applications\/([A-Z])$/.exec(url.pathname);
    if (detail) {
      requested.push(detail[1]);
      return route.fulfill({ json: items.find((entry) => entry.id === detail[1]) });
    }
    if (url.pathname === "/" || /^\/(?:css|js|vendor|fonts)\//.test(url.pathname)
      || /^\/(?:favicon\.svg|wappen\.svg|fonts\.css)$/.test(url.pathname)) {
      const path = new URL(url.pathname === "/" ? "index.html" : `.${url.pathname}`, staticRoot);
      return route.fulfill({ path: fileURLToPath(path) });
    }
    return route.abort();
  });
  await page.goto(origin);
  await expect(page.locator("#tbody tr[data-id]")).toHaveCount(items.length);
  return requested;
}

test("Nächster Fall folgt dem Filter und lädt den einzigen ausgewählten offenen Fall nicht erneut", async ({ page }) => {
  const requested = await showWorklist(page, [row("A", "cleared"), row("B", "new")]);
  const next = page.locator("#nextOpen");
  await expect(next).toBeEnabled();
  await page.locator("#fltWf").selectOption("cleared");
  await expect(next).toBeDisabled({ timeout: 1800 });
  await page.locator("#fltWf").selectOption("");
  await expect(next).toBeEnabled();
  await next.press("Enter");
  await expect.poll(() => requested.slice()).toEqual(["B"]);
  await expect(next).toBeDisabled();
});

test("Mit zwei offenen Fällen bleibt die Tastatursteuerung zum Wechseln verfügbar", async ({ page }) => {
  const requested = await showWorklist(page, [row("B", "new"), row("C", "under-review")]);
  const next = page.locator("#nextOpen");
  await next.press("Enter");
  await expect.poll(() => requested.length).toBe(1);
  await expect(next).toBeEnabled();
  await next.press("Enter");
  await expect.poll(() => requested.length).toBe(2);
  expect([...new Set(requested)].sort()).toEqual(["B", "C"]);
});
