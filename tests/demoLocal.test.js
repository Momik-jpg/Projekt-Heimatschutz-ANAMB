import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";

const waitForOutput = async (child, getOutput) => {
  for (let attempt = 0; attempt < 80; attempt++) {
    const output = getOutput();
    const address = output.match(/Lokale Demo: (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    const password = output.match(/Demo-Passwort: (\S+)/)?.[1];
    if (address && password) return { address, password };
    if (child.exitCode !== null) throw new Error("Demo stopped before reporting its address.");
    await sleep(100);
  }
  throw new Error("Demo did not report a loopback address and login.");
};

test("one-command demo isolates data and external integrations", { timeout: 15_000 }, async (context) => {
  const fixture = await mkdtemp(join(tmpdir(), "heimatschutz-demo-test-"));
  const existingFile = join(fixture, "existing.sqlite");
  await writeFile(existingFile, "untouched example");
  const child = spawn(process.execPath, ["scripts/demo-local.mjs"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATABASE_PATH: existingFile,
      MASTER_ACCOUNT_PASSWORD: "not-the-demo-password",
      SEED_USER_PASSWORDS_JSON: '{"master":"never-use-this-test-value"}',
      SYNC_SOURCE_URL: "http://127.0.0.1:9/not-a-fixture-source",
      TMPDIR: fixture,
      TMP: fixture,
      TEMP: fixture
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const stopped = once(child, "exit");
  let output = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { output += chunk; });
  // Drain stderr without including local login material in the test log.
  child.stderr.resume();
  context.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await stopped;
    await rm(fixture, { recursive: true, force: true });
  });

  const { address, password } = await waitForOutput(child, () => output);
  assert.notEqual(password, "not-the-demo-password");
  assert.notEqual(password, "never-use-this-test-value");
  const page = await fetch(address);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /connect-src 'self'; img-src 'self' data: blob:/);
  assert.match(await page.text(), /<title>Lokale Demo ·.*Demo-Hinweis/s);

  const loggedIn = await fetch(address + "/api/auth/login", {
    method: "POST",
    headers: { Origin: address, "Content-Type": "application/json" },
    body: JSON.stringify({ username: "master", password })
  });
  assert.equal(loggedIn.status, 200);
  assert.equal((await loggedIn.json()).authenticated, true);
  const cookie = loggedIn.headers.getSetCookie()[0].split(";")[0];

  const response = await fetch(address + "/api/applications", { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.deepEqual(items.map(({ id }) => id).sort(), ["DEMO-001", "DEMO-002"]);
  assert(items.every(({ sourceUrl, description }) => !sourceUrl && description.startsWith("Fiktiver Fall:")));

  const sync = await fetch(address + "/api/sync/?manual=1", { method: "POST", headers: { Origin: address, Cookie: cookie } });
  assert.equal(sync.status, 403);
  assert.match((await sync.json()).error, /Demo deaktiviert/);
  assert.equal(await readFile(existingFile, "utf8"), "untouched example");

  if (process.platform !== "win32") {
    child.kill("SIGINT");
    const [code] = await stopped;
    assert.equal(code, 0);
    assert.deepEqual(await readdir(fixture), ["existing.sqlite"]);
  }
});
