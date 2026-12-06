import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { E2E_WEB_SERVER_ENV } from "../../playwright.config.js";
import { findAvailablePort, waitForExpectedServer } from "./runnerSupport.mjs";

const isWindows = process.platform === "win32";

function pipePrefixed(stream, prefix) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    for (const line of chunk.split(/\r?\n/)) {
      if (line) {
        console.error(`${prefix} ${line}`);
      }
    }
  });
}

async function waitForChild(child) {
  const result = await Promise.race([
    once(child, "exit").then(([code, signal]) => ({ code, signal })),
    once(child, "error").then(([error]) => {
      throw error;
    })
  ]);
  const { code, signal } = result;
  return { code, signal };
}

function runNodeChild(args, options) {
  return waitForChild(spawn(process.execPath, args, options));
}

function forceKillWindowsProcess(pid) {
  return waitForChild(spawn("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" }));
}

async function stopProcessTree(child) {
  if (!child.pid || child.exitCode !== null) {
    return;
  }

  if (isWindows) {
    child.kill();
    const exited = once(child, "exit").then(() => true);
    const timedOut = delay(5000).then(() => false);
    if (!(await Promise.race([exited, timedOut]))) {
      await forceKillWindowsProcess(child.pid).catch(() => {});
    }
    return;
  }

  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    return;
  }

  const exited = once(child, "exit").then(() => true);
  const timedOut = delay(5000).then(() => false);
  if (!(await Promise.race([exited, timedOut]))) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // Prozess ist bereits weg.
    }
  }
}

async function runPlaywright(args) {
  const port = await findAvailablePort();
  const instanceId = randomUUID();
  const serverUrl = `http://127.0.0.1:${port}`;
  const directory = await mkdtemp(join(tmpdir(), "heimatschutz-e2e-"));
  let server;

  try {
    server = spawn(process.execPath, ["server/app.js"], {
      cwd: process.cwd(),
      detached: !isWindows,
      env: {
        ...process.env,
        ...E2E_WEB_SERVER_ENV,
        PORT: String(port),
        E2E_INSTANCE_ID: instanceId,
        DATABASE_PATH: join(directory, "fixtures.sqlite")
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    pipePrefixed(server.stdout, "[E2E server]");
    pipePrefixed(server.stderr, "[E2E server]");

    await waitForExpectedServer({ child: server, serverUrl, instanceId });
    const result = await runNodeChild(["node_modules/playwright/cli.js", "test", ...args], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PLAYWRIGHT_SKIP_WEB_SERVER: "true",
        E2E_PORT: String(port),
        E2E_INSTANCE_ID: instanceId
      },
      stdio: "inherit"
    });
    return result.signal ? 1 : result.code ?? 1;
  } finally {
    if (server) await stopProcessTree(server);
    await rm(directory, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
// Every shard uses separate demo data and a fresh server. Keep production's
// middleware unchanged rather than sharing one request budget across all specs.
const suites = args.length > 0 ? [args] : [
  ["--shard=1/2", "--output=test-results/shard-1"],
  ["--shard=2/2", "--output=test-results/shard-2"]
];
for (const suite of suites) {
  try {
    const exitCode = await runPlaywright(suite);
    if (exitCode !== 0) process.exitCode = exitCode;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
