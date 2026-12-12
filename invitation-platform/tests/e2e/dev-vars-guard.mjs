import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export const E2E_DEV_VARS_HEADER = "# E2E_TEMP_DEV_VARS";

export function createE2eDevVarsContent(port = "4322") {
  return [
    E2E_DEV_VARS_HEADER,
    `APP_BASE_URL="http://localhost:${port}"`,
    'SESSION_SECRET="test-session-secret-minimum-32-chars"',
    'EMAIL_PROVIDER="mock"',
    'EMAIL_FROM="Dear Cupid <no-reply@dearcupid.my.id>"',
    'PUBLIC_TURNSTILE_SITE_KEY="mock"',
    'TURNSTILE_SECRET_KEY="mock"',
    'PAYMENT_PROVIDER="mock"',
    "",
  ].join("\n");
}

export function setupE2eDevVars(rootDir, port = "4322") {
  const devVarsPath = path.join(rootDir, ".dev.vars");
  const backupPath = path.join(rootDir, ".dev.vars.e2e-backup");

  if (existsSync(devVarsPath) && !existsSync(backupPath)) {
    const existingContent = readFileSync(devVarsPath, "utf8");
    if (!existingContent.startsWith(E2E_DEV_VARS_HEADER)) {
      writeFileSync(backupPath, existingContent, "utf8");
    }
  }

  writeFileSync(devVarsPath, createE2eDevVarsContent(port), "utf8");
}

export function restoreE2eDevVars(rootDir) {
  const devVarsPath = path.join(rootDir, ".dev.vars");
  const backupPath = path.join(rootDir, ".dev.vars.e2e-backup");

  try {
    if (existsSync(backupPath)) {
      const backupContent = readFileSync(backupPath, "utf8");
      writeFileSync(devVarsPath, backupContent, "utf8");
      unlinkSync(backupPath);
      return;
    }

    if (existsSync(devVarsPath)) {
      const currentContent = readFileSync(devVarsPath, "utf8");
      if (currentContent.startsWith(E2E_DEV_VARS_HEADER)) {
        unlinkSync(devVarsPath);
      }
    }
  } catch {
    // Ignore cleanup errors on shutdown
  }
}
