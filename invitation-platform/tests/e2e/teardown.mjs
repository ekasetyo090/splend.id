import path from "node:path";
import { restoreE2eDevVars } from "./dev-vars-guard.mjs";

export default async function globalTeardown() {
  const rootDir = path.resolve(import.meta.dirname, "../..");
  restoreE2eDevVars(rootDir);
}
