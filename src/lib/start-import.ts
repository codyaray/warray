import { spawn } from "node:child_process";
import { join } from "node:path";

/**
 * Starts the nightly importer for one organization and lets go of it: it keeps running after the request ends, and the
 * lock in the database keeps a second one out. It reads its own credentials and DATABASE_URL (the app's environment).
 * `full` reloads the whole history instead of the recent months.
 */
export function startImport(orgId: string, full: boolean, root: string = process.cwd()): void {
  const child = spawn(
    process.execPath,
    [join(root, "scripts", "nightly-import.ts"), "--org-id", orgId, ...(full ? ["--full"] : [])],
    { cwd: root, detached: true, stdio: "ignore" },
  );
  child.on("error", () => {}); // a missing script shows up as an import that never ran, on the page
  child.unref();
}
