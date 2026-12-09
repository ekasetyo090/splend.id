import { existsSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";

export default async function globalTeardown() {
  const rootDir = path.resolve(import.meta.dirname, "../..");
  const devVarsPath = path.join(rootDir, ".dev.vars");
  if (!existsSync(devVarsPath)) {
    return;
  }

  try {
    const content = readFileSync(devVarsPath, "utf8");
    if (content.startsWith("# E2E_TEMP_DEV_VARS")) {
      unlinkSync(devVarsPath);
    }
  } catch {
    // Ignore cleanup error
  }
}
