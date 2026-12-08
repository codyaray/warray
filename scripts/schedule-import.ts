// Run the nightly import on this Mac with a per-user launchd agent. From the main checkout, not a worktree:
//
//   node scripts/schedule-import.ts install [--hour 2] [--minute 0] [--months 3] [--full-every-days 7] [--since YYYY-MM]
//   node scripts/schedule-import.ts status
//   node scripts/schedule-import.ts uninstall

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { schedule } from "./launch-agent.ts";

try {
  schedule(process.argv.slice(2), {
    platform: process.platform,
    root: join(import.meta.dirname, ".."),
    node: process.execPath,
    home: homedir(),
    uid: process.getuid?.() ?? 0,
    launchctl: (args) => {
      const r = spawnSync("/bin/launchctl", args, { encoding: "utf8" });
      return { ok: r.status === 0, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
    },
    print: (line) => console.log(line),
  });
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
