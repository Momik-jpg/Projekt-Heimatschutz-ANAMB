import { expect, test } from "@playwright/test";

async function holdRequest(page, path) {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const started = page.waitForRequest((request) => new URL(request.url()).pathname === path);
  await page.route(`**${path}`, async (route) => {
    await pending;
    await route.continue();
  });
  return { started, release };
}

test("Startup: am schmalen Bildschirm ist beim Warten ein Hinweis mit Neuladen sichtbar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const config = await holdRequest(page, "/api/auth/config");
  try {
    await page.goto("/");
    await config.started;
    await expect(page.getByRole("status").filter({ hasText: "Die Sitzung wird geprüft" })).toBeVisible();
    const reload = page.getByRole("link", { name: "Seite neu laden" });
    await expect(reload).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(reload).toBeFocused();
    await expect(page.locator("#authShell")).toBeHidden();
    await expect(page.locator("#appShell")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  } finally {
    config.release();
  }
  await expect(page.getByRole("heading", { name: "Anmelden und produktiv arbeiten" })).toBeVisible();
  await expect(page.locator("#loginUsername")).toBeFocused();
  await expect(page.getByRole("link", { name: "Seite neu laden" })).toBeHidden();
});

test("Startup: gespeicherte Sitzung öffnet direkt den Arbeitsplatz", async ({ page }) => {
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await expect(page.locator("#appShell")).toBeVisible();

  const session = await holdRequest(page, "/api/auth/session");
  try {
    await page.reload();
    await session.started;
    await expect(page.getByRole("status").filter({ hasText: "Die Sitzung wird geprüft" })).toBeVisible();
    await expect(page.locator("#authShell")).toBeHidden();
    await expect(page.locator("#appShell")).toBeHidden();
  } finally {
    session.release();
  }
  await expect(page.locator("#appShell")).toBeVisible();
  await expect(page.getByRole("link", { name: "Seite neu laden" })).toBeHidden();
  await expect(page.locator("#authShell")).toBeHidden();
});

test("Startup: Neuladen funktioniert auch nach fehlendem Startskript", async ({ page }) => {
  await page.route("**/js/boot.js", (route) => route.abort(), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Arbeitsplatz wird geladen" })).toBeVisible();
  await expect(page.locator("#authShell")).toBeHidden();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Seite neu laden" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#loginUsername")).toBeFocused();
  await expect(page.getByRole("link", { name: "Seite neu laden" })).toBeHidden();
});

test.describe("Startup ohne JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("zeigt die bestehende Erklärung statt eines dauerhaften Ladehinweises", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("alert").filter({ hasText: "Diese Anwendung benötigt JavaScript" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Seite neu laden" })).toBeHidden();
  });
});

for (const path of ["/api/auth/config", "/api/auth/session"]) {
  test(`Startup: ein hängender Abruf zeigt nach der Wartefrist Neuladen an (${path})`, async ({ page }) => {
    await page.clock.install();
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const started = page.waitForRequest((request) => new URL(request.url()).pathname === path);
    await page.route(`**${path}`, async (route) => {
      await pending;
      await route.abort().catch(() => {});
    }, { times: 1 });
    try {
      await page.goto("/");
      await started;
      await expect(page.getByRole("heading", { name: "Arbeitsplatz wird geladen" })).toBeVisible();
      await page.clock.fastForward(12001);
      await expect(page.getByRole("heading", { name: "Arbeitsplatz nicht geladen" })).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Zeitlimit für die Sitzungsprüfung erreicht." })).toBeVisible();
      await expect(page.locator("#authShell")).toBeHidden();
      await expect(page.locator("#appShell")).toBeHidden();
    } finally {
      release();
    }
    await page.getByRole("link", { name: "Seite neu laden" }).click();
    await expect(page.locator("#loginUsername")).toBeVisible();
  });
}
