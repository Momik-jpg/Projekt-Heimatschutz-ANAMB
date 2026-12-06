import { expect, test } from "@playwright/test";

test("Quellennachweis-Beschriftungen bleiben im hellen und dunklen Modus lesbar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/api/agis/**", (route) => route.abort());
  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  await expect(page.locator("#appShell")).toBeVisible();
  await page.locator("#tbody tr[data-id], #tbody [data-show-older]").first().waitFor({ state: "visible" });
  const disclosure = page.locator("[data-show-older]");
  if (await disclosure.isVisible()) await disclosure.click();
  await page.locator("#tbody [data-open-application]").first().click();

  const card = page.locator("#sourceEvidenceCard");
  const labels = card.locator(".source-evidence-facts dt");
  const toggle = page.locator("#themeToggle");
  await expect(card).toBeVisible();
  await expect(labels.first()).toBeVisible();
  for (const dark of [false, true]) {
    await expect(toggle).toHaveAttribute("aria-pressed", String(dark));
    const contrast = await labels.evaluateAll((elements) => {
      // Chromium computes these styles as RGB or RGBA. Alpha is composited
      // through the ancestor backgrounds before calculating contrast.
      const channels = (css) => css.match(/\d+(?:\.\d+)?/g).map(Number);
      const blend = (front, behind) => {
        const alpha = front[3] ?? 1;
        return front.slice(0, 3).map((channel, index) => channel * alpha + behind[index] * (1 - alpha));
      };
      const luminance = (rgb) =>
        rgb.map((channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        }).reduce((value, channel, index) => value + channel * [0.2126, 0.7152, 0.0722][index], 0);
      return elements.map((label) => {
        const layers = [];
        for (let node = label; node; node = node.parentElement) {
          layers.push(channels(getComputedStyle(node).backgroundColor));
        }
        const background = layers.reverse().reduce((behind, front) => blend(front, behind), [255, 255, 255]);
        const foreground = blend(channels(getComputedStyle(label).color), background);
        const levels = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
        return (levels[1] + 0.05) / (levels[0] + 0.05);
      });
    });
    // WCAG 1.4.3 threshold for normal-sized text; scoped to these labels.
    for (const ratio of contrast) expect(ratio, dark ? "dunkler Modus" : "heller Modus").toBeGreaterThanOrEqual(4.5);
    if (!dark) await toggle.click();
  }
});
