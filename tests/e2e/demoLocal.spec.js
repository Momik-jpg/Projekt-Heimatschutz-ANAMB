import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { waitForDemoOutput } from "../support/demoProcess.mjs";

async function checkLocalDemo(page, width, height, keyboard) {
  const scratch = await mkdtemp(join(tmpdir(), "heimatschutz-demo-ui-"));
  const child = spawn(process.execPath, ["scripts/demo-local.mjs"], {
    env: { ...process.env, TMPDIR: scratch, TEMP: scratch, TMP: scratch },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const exited = once(child, "exit");
  let output = "";
  child.stderr.resume();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { output += chunk; });

  try {
    const { address, password } = await waitForDemoOutput(child, () => output);
    const external = [];
    await page.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      if (origin === address) return route.continue();
      external.push(origin);
      return route.abort();
    });

    await page.setViewportSize({ width, height });
    const activate = (target) => keyboard ? target.press("Enter") : target.click();
    const expectNoViewportOverflow = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    };
    await page.goto(address);
    await expect(page.getByLabel("Demo-Hinweis")).toBeVisible();
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill(password);
    await expectNoViewportOverflow();
    await activate(page.locator(keyboard ? "#loginPassword" : "#loginButton"));

    await activate(page.getByRole("button", { name: /Fall DEMO-001.*öffnen/ }));
    if (keyboard) await expect(page.locator("#detailHeading")).toBeFocused();
    await expectNoViewportOverflow();
    await expect(page.getByText("Fiktiver Fall: Gutachten zur Fassade vorbereiten.", { exact: false }).first()).toBeVisible();
    await expect(page.getByLabel("Demo-Hinweis")).toBeVisible();
    await expect(page.getByText("Live-Import und externe Karten sind deaktiviert.")).toBeVisible();
    await expect(page.locator("#agisLink")).toBeHidden();
    await expect(page.locator("#loadExternalMap")).toBeHidden();
    await expect(page.locator("#syncBtn")).toBeHidden();
    await expect(page.getByRole("button", { name: "Verwaltung" })).toBeHidden();

    const note = page.getByRole("textbox", { name: "Interne Notiz" });
    const first = page.getByRole("button", { name: /Fall DEMO-001.*öffnen/ });
    const second = page.getByRole("button", { name: /Fall DEMO-002.*öffnen/ });
    const exampleNote = "Fiktive Prüfnotiz: Fassade mit den Plänen vergleichen.";
    await note.fill(exampleNote);
    const saved = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/applications/DEMO-001" &&
      response.request().method() === "PATCH");
    await activate(page.locator("#saveBtn"));
    expect((await saved).ok()).toBe(true);

    await activate(second);
    await expect(note).not.toHaveValue(exampleNote);

    await page.reload();
    await activate(first);
    await expect(note).toHaveValue(exampleNote);

    const blocked = await page.evaluate(() => fetch("https://demo.invalid/fixture")
      .then(() => false, () => true));
    expect(blocked).toBe(true);
    expect(external).toEqual([]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill(process.platform === "win32" ? "SIGTERM" : "SIGINT");
    const [code] = await exited;
    try {
      if (process.platform !== "win32") {
        expect(code).toBe(0);
        expect(await readdir(scratch)).toEqual([]);
      }
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}

for (const [width, height, keyboard] of [[390, 844, false], [320, 720, true]]) {
  test(`Lokale Demo bei ${width}px: speichern, neu laden und externe Quellen blockieren`, async ({ page }) => {
    test.setTimeout(45_000);
    await checkLocalDemo(page, width, height, keyboard);
  });
}
