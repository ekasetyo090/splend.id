import { spawn, spawnSync } from "node:child_process";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const rootDir = path.resolve(import.meta.dirname, "../..");
const devVarsPath = path.join(rootDir, ".dev.vars");
const wranglerBin = path.join(rootDir, "node_modules/wrangler/bin/wrangler.js");
const astroBin = path.join(rootDir, "node_modules/astro/bin/astro.mjs");

const E2E_DEV_VARS = [
  "# E2E_TEMP_DEV_VARS",
  'APP_BASE_URL="http://localhost:4321"',
  'SESSION_SECRET="test-session-secret-minimum-32-chars"',
  'EMAIL_PROVIDER="mock"',
  'EMAIL_FROM="Undangan Digital <noreply@example.com>"',
  'PUBLIC_TURNSTILE_SITE_KEY="mock"',
  'TURNSTILE_SECRET_KEY="mock"',
  'PAYMENT_PROVIDER="mock"',
  "",
].join("\n");

let createdTempDevVars = false;

function cleanupTempDevVars() {
  if (createdTempDevVars && existsSync(devVarsPath)) {
    try {
      unlinkSync(devVarsPath);
    } catch {
      // Ignore cleanup errors on exit
    }
    createdTempDevVars = false;
  }
}

function runSyncOrThrow(args, label) {
  const result = spawnSync(process.execPath, args, {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
    },
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status ?? "unknown"}`);
  }
}

if (!existsSync(devVarsPath)) {
  writeFileSync(devVarsPath, E2E_DEV_VARS, "utf8");
  createdTempDevVars = true;
}

runSyncOrThrow(
  [wranglerBin, "d1", "migrations", "apply", "DB", "--local", "-y"],
  "D1 local migrations",
);
runSyncOrThrow(
  [
    wranglerBin,
    "d1",
    "execute",
    "DB",
    "--local",
    "--file=./src/db/seed.sql",
    "-y",
  ],
  "D1 local seed",
);

const server = spawn(
  process.execPath,
  [astroBin, "dev", "--port", "4321", "--host", "localhost"],
  {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
    },
  },
);

function shutdown(signal) {
  if (!server.killed) {
    server.kill(signal);
  }
  cleanupTempDevVars();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("exit", cleanupTempDevVars);

server.on("exit", (code) => {
  cleanupTempDevVars();
  process.exit(code ?? 0);
});
