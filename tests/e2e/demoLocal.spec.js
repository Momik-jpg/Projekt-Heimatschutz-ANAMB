import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { waitForDemoOutput } from "../support/demoProcess.mjs";

test("Lokale Demo: Fall bearbeiten, per Tastatur filtern und externe Quellen blockieren", async ({ page }) => {
  test.setTimeout(45_000);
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

    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto(address);
    await expect(page.getByLabel("Demo-Hinweis")).toBeVisible();
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill(password);
    await page.locator("#loginButton").click();

    await page.getByRole("button", { name: /Fall DEMO-001.*öffnen/ }).click();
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
    await page.locator("#saveBtn").click();
    expect((await saved).ok()).toBe(true);

    await second.click();
    await expect(note).not.toHaveValue(exampleNote);

    await page.reload();
    await first.click();
    await expect(note).toHaveValue(exampleNote);

    const municipality = page.locator("#fltMun");
    await municipality.selectOption("Baden");
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
    const search = page.locator("#fltSearch");
    await search.fill("kein passender Beispielort");
    const reset = page.locator("#tbody").getByRole("button", { name: "Filter zurücksetzen" });
    await reset.focus();
    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await expect(municipality).toHaveValue("");
    await first.click();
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
});
