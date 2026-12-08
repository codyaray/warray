// Import everything, unattended: every organization with saved AppFolio credentials, every property group it has.
// Recent months every night, the full history about once a week. Exits non-zero if anything failed.
//
//   node --env-file=.env.local scripts/nightly-import.ts \
//        [--months 3] [--full-every-days 7] [--since 2021-01] [--full] [--allow-remote]
//
// Logs counts, never row values, to .local-data/nightly-import.log; on a Mac a failure also shows a notification.
// Needs only DATABASE_URL, so another scheduler can run the same command (--allow-remote for a hosted database).
// To run it every night on this Mac: scripts/schedule-import.ts install.

import { execFile, execFileSync } from "node:child_process";
import { join } from "node:path";
import pg from "pg";
import { appendLog, notifyMac, parseOptions, planNight, rotate, runNightly } from "./nightly.ts";

const root = join(import.meta.dirname, "..");
const log = join(root, ".local-data", "nightly-import.log");
const GROUP_TIMEOUT_MS = 3 * 60 * 60_000; // a full history is well under an hour

const options = parseOptions(process.argv.slice(2));
rotate(join(root, ".local-data", "nightly-import.stderr.log")); // written by the launch agent

process.exit(await runNightly({
  plan: async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 30_000 });
    await db.connect();
    try {
      return await planNight(db, new Date().toISOString().slice(0, 10), options);
    } finally {
      await db.end();
    }
  },
  runImport: (args) => new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [join(import.meta.dirname, "appfolio-import.ts"), ...args],
      { maxBuffer: 20 * 1024 * 1024, timeout: GROUP_TIMEOUT_MS },
      (error, stdout, stderr) => {
        if (error && typeof error.code === "string") return reject(error);
        resolve({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, output: `${stdout}\n${stderr}` });
      },
    );
  }),
  log: (line) => {
    console.log(line);
    appendLog(log, line);
  },
  notify: (message) => notifyMac(message, (file, args) => execFileSync(file, args, { stdio: "ignore", timeout: 10_000 })),
}, options));
