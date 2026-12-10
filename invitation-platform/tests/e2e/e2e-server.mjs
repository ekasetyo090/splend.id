import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { restoreE2eDevVars, setupE2eDevVars } from "./dev-vars-guard.mjs";

const rootDir = path.resolve(import.meta.dirname, "../..");
const e2ePort = process.env.E2E_PORT || "4322";
const wranglerBin = path.join(rootDir, "node_modules/wrangler/bin/wrangler.js");
const astroBin = path.join(rootDir, "node_modules/astro/bin/astro.mjs");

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

setupE2eDevVars(rootDir, e2ePort);

let server;
function cleanupAndRestore() {
  restoreE2eDevVars(rootDir);
}

process.on("exit", cleanupAndRestore);

function shutdown(signal) {
  if (server && !server.killed) {
    server.kill(signal);
  }
  cleanupAndRestore();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

try {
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
} catch (err) {
  cleanupAndRestore();
  throw err;
}

server = spawn(
  process.execPath,
  [astroBin, "dev", "--port", e2ePort, "--host", "localhost", "--ignore-lock"],
  {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
    },
  },
);

server.on("exit", (code) => {
  cleanupAndRestore();
  process.exit(code ?? 0);
});
