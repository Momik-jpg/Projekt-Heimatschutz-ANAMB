import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

// This is an isolated CLI process. Never use a database, token, account or
// mail configuration inherited from a production shell.
const allowedEnvironment = new Set(["PATH", "SYSTEMROOT", "WINDIR", "HOME", "USERPROFILE", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL"]);
for (const key of Object.keys(process.env)) {
  if (!allowedEnvironment.has(key.toUpperCase())) delete process.env[key];
}
process.env.NODE_ENV = "development";
process.env.MIGRATION_BACKUP = "false";

const { createApp } = await import("../server/app.js");
const { insertSeedRecords } = await import("../server/db/seed.js");
const { createGracefulShutdown } = await import("../server/gracefulShutdown.js");
const { setCommonSecurityHeaders } = await import("../server/httpSecurity.js");

const loopback = "127.0.0.1";
const directory = mkdtempSync(join(tmpdir(), "heimatschutz-demo-"));
const password = "Demo1!" + randomBytes(18).toString("base64url");
const noExternalRequest = async () => { throw new Error("Externe Quellen sind in dieser Demo deaktiviert."); };
const offlinePolicy = [
  "default-src 'self'", "connect-src 'self'", "img-src 'self' data: blob:",
  "font-src 'self' data:", "style-src 'self' 'unsafe-inline'", "frame-src 'none'", "form-action 'self'"
].join("; ");

let instance;
try {
  instance = createApp({
    dbPath: join(directory, "demo.sqlite"),
    seedDemoApplications: false,
    masterAccountPassword: password,
    defaultLoginPassword: "",
    masterSetupEmail: "",
    turnstileSiteKey: "",
    turnstileSecretKey: "",
    mailService: { isConfigured: () => false, sendMail: noExternalRequest },
    syncSourceUrl: "",
    syncFetchImpl: noExternalRequest,
    agisFetchImpl: noExternalRequest,
    agisAssessmentEnabled: false,
    agisRefreshOnStart: false,
    geocodeEnabled: false,
    autoSyncEnabled: false,
    autoSyncRunOnStart: false,
    maintenanceEnabled: false,
    backupEnabled: false
  });
  await instance.ready;

  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const sample = (id, municipality, description, status) => ({
    id, municipality, description, source: "Fiktives Beispiel", sourceReference: id, sourceUrl: "",
    address: "Musterweg 1 (fiktiv)", publicationDate: day(-2), deadlineDate: day(12),
    projectType: "Fiktiver Umbau", protectionStatus: "manual-review", agisMatch: "Nicht geprüft",
    workflowStatus: status
  });

  // Replace the default team roster in the disposable database, not in any real instance.
  instance.db.prepare("DELETE FROM users WHERE username <> ?").run("master");
  insertSeedRecords(instance.db, [
    sample("DEMO-001", "Aarau", "Fiktiver Fall: Gutachten zur Fassade vorbereiten.", "new"),
    sample("DEMO-002", "Baden", "Fiktiver Fall: Notiz zur Dachsanierung erfassen.", "under-review")
  ], new Date().toISOString());

  const template = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  if (!template.includes("<body>") || !template.includes("</head>")) {
    throw new Error("Der Hinweis für die Demo-Seite kann nicht eingefügt werden.");
  }
  // Keep production controls intact. The fictional demo only teaches the
  // worklist; it must not offer admin, live-sync or external map actions.
  const demoStyles = `<style>
    body[data-local-demo] #syncBtn,
    body[data-local-demo] [data-view="admin"],
    body[data-local-demo] #view-work .titleband-meta,
    body[data-local-demo] #agisLink,
    body[data-local-demo] #loadExternalMap,
    body[data-local-demo] #mapPrivacy { display: none; }
    .local-demo-notice { padding: .65rem 1rem; background: #fff4ce; color: #342200; }
  </style>`;
  const demoPage = template
    .replace("<title>", "<title>Lokale Demo · ")
    .replace("</head>", `${demoStyles}</head>`)
    .replace("<body>", '<body data-local-demo><aside class="local-demo-notice" aria-label="Demo-Hinweis"><strong>Lokale Demo:</strong> Ausschliesslich fiktive Fälle. Live-Import und externe Karten sind deaktiviert.</aside>');
  const server = createServer((request, response) => {
    // Append an independent restrictive policy after the normal app headers.
    // The local UI remains usable; browser map tiles and external APIs do not.
    const writeHead = response.writeHead.bind(response);
    response.writeHead = (...args) => {
      response.appendHeader("Content-Security-Policy", offlinePolicy);
      return writeHead(...args);
    };
    const path = request.url?.split("?")[0].replace(/\/+$/, "") || "/";
    if ((path === "/" || path === "/index.html") && (request.method === "GET" || request.method === "HEAD")) {
      setCommonSecurityHeaders(request, response, () => {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        response.end(request.method === "GET" ? demoPage : undefined);
      });
      return;
    }
    if ((path === "/api/sync" && request.method !== "GET") || path === "/api/agis/features") {
      response.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Live-Sync und AGIS sind in der Demo deaktiviert." }));
      return;
    }
    instance.app(request, response);
  });
  server.listen(0, loopback);
  await once(server, "listening");

  const shutdown = createGracefulShutdown({
    server,
    stopBackgroundJobs: instance.stopBackgroundJobs,
    closeDatabase: () => {
      try {
        instance.db.close();
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  console.log("Lokale Demo: http://" + loopback + ":" + server.address().port);
  console.log("Benutzer: master");
  console.log("Demo-Passwort: " + password);
  console.log("Nur fiktive Fälle; kein Live-Sync. Ctrl+C beendet die Demo.");
} catch (error) {
  try {
    instance?.stopBackgroundJobs();
    instance?.db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  console.error("Demo konnte nicht gestartet werden:", error.message);
  process.exitCode = 1;
}
