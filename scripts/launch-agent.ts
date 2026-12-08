// The per-user launchd agent that runs scripts/nightly-import.ts (macOS). See scripts/schedule-import.ts.
// The plist holds paths and the time, never a secret: Node reads .env.local when the job starts.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseOptions } from "./nightly.ts";

export const LABEL = "local.ream.nightly-import";
export const DEFAULT_HOUR = 2;

export interface Agent {
  label: string;
  node: string;
  root: string;
  hour: number;
  minute: number;
  /** Handed to nightly-import.ts. */
  args: string[];
}

const xml = (v: string) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function plist(a: Agent): string {
  // caffeinate -i: an idle Mac must not go to sleep in the middle of a run.
  const command = ["/usr/bin/caffeinate", "-i", a.node, `--env-file=${join(a.root, ".env.local")}`, join(a.root, "scripts", "nightly-import.ts"), ...a.args];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(a.label)}</string>
  <key>ProgramArguments</key>
  <array>
${command.map((c) => `    <string>${xml(c)}</string>`).join("\n")}
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(a.root)}</string>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>${a.hour}</integer>
    <key>Minute</key>
    <integer>${a.minute}</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>/dev/null</string>
  <key>StandardErrorPath</key>
  <string>${xml(join(a.root, ".local-data", "nightly-import.stderr.log"))}</string>
</dict>
</plist>
`;
}

export interface Machine {
  platform: string;
  root: string;
  node: string;
  home: string;
  uid: number;
  launchctl: (args: string[]) => { ok: boolean; output: string };
  print: (line: string) => void;
}

/** In a linked worktree `.git` is a file pointing elsewhere; in the main checkout it is a directory. */
export function isWorktree(root: string): boolean {
  const dotGit = join(root, ".git");
  return existsSync(dotGit) && !statSync(dotGit).isDirectory();
}

function time(argv: string[], name: string, fallback: number, max: number): number {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1] ?? "";
  if (!/^\d{1,2}$/.test(v) || Number(v) > max) throw new Error(`--${name} takes a number from 0 to ${max}`);
  return Number(v);
}

/** The options of nightly-import.ts given to `install`, checked now rather than at 2 in the morning. */
function nightlyArgs(argv: string[]): string[] {
  parseOptions(argv);
  const out: string[] = [];
  for (const name of ["months", "full-every-days", "since"]) {
    const i = argv.indexOf(`--${name}`);
    if (i > -1) out.push(`--${name}`, argv[i + 1]);
  }
  return out;
}

export const USAGE = "usage: schedule-import.ts install [--hour 2] [--minute 0] [--months 3] [--full-every-days 7] [--since YYYY-MM] | uninstall | status";

export function schedule([command, ...argv]: string[], m: Machine): void {
  if (m.platform !== "darwin") throw new Error("Scheduling uses launchd, which is macOS only. Elsewhere, schedule scripts/nightly-import.ts yourself.");
  const file = join(m.home, "Library", "LaunchAgents", `${LABEL}.plist`);
  const domain = `gui/${m.uid}`;
  const service = `${domain}/${LABEL}`;

  if (command === "install") {
    if (isWorktree(m.root)) throw new Error("Refusing to schedule from a git worktree, which gets deleted. Run this from the main checkout.");
    if (!existsSync(join(m.root, ".env.local"))) throw new Error("There is no .env.local in this checkout (see README).");
    const agent: Agent = {
      label: LABEL, node: m.node, root: m.root,
      hour: time(argv, "hour", DEFAULT_HOUR, 23), minute: time(argv, "minute", 0, 59),
      args: nightlyArgs(argv),
    };
    mkdirSync(join(m.root, ".local-data"), { recursive: true });
    mkdirSync(join(m.home, "Library", "LaunchAgents"), { recursive: true });
    writeFileSync(file, plist(agent));
    m.launchctl(["bootout", service]); // replaces an earlier install; fails harmlessly when there is none
    const loaded = m.launchctl(["bootstrap", domain, file]);
    if (!loaded.ok) throw new Error(`launchctl could not load ${file}: ${loaded.output.trim()}`);
    const at = `${String(agent.hour).padStart(2, "0")}:${String(agent.minute).padStart(2, "0")}`;
    m.print(`Installed: runs every day at ${at} from ${m.root} with ${m.node}.`);
    m.print("Install again after moving the checkout or changing the Node version.");
  } else if (command === "uninstall") {
    const out = m.launchctl(["bootout", service]);
    if (!out.ok && m.launchctl(["print", service]).ok) throw new Error(`launchctl could not unload it: ${out.output.trim()}`);
    rmSync(file, { force: true });
    m.print("Uninstalled.");
  } else if (command === "status") {
    if (!existsSync(file)) m.print("Not installed.");
    else {
      const loaded = m.launchctl(["print", service]);
      m.print(`Installed: ${file}`);
      m.print(loaded.ok ? "Loaded." : "NOT loaded: run install again.");
      // launchctl's output is not a stable format, so these lines are shown as they are when present.
      for (const line of loaded.output.split("\n")) if (/^\t(state|runs|last exit code) = /.test(line)) m.print(line.trim());
    }
    const log = join(m.root, ".local-data", "nightly-import.log");
    if (existsSync(log)) {
      m.print(`Last log lines (${log}):`);
      for (const line of readFileSync(log, "utf8").trimEnd().split("\n").slice(-8)) m.print(`  ${line}`);
    }
  } else {
    throw new Error(USAGE);
  }
}
