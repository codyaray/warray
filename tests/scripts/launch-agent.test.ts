import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LABEL, plist, schedule, type Machine } from "@/scripts/launch-agent";

const agent = { label: LABEL, node: "/opt/node/bin/node", root: "/Users/example/ream", hour: 2, minute: 30, args: ["--months", "3"] };
const strings = (xml: string) => [...xml.matchAll(/<string>(.*?)<\/string>/g)].map((m) => m[1]);

describe("plist", () => {
  it("runs the nightly script with absolute paths and the checkout's env file", () => {
    const out = plist(agent);
    expect(strings(out).slice(0, 8)).toEqual([
      LABEL,
      "/usr/bin/caffeinate", "-i",
      "/opt/node/bin/node",
      "--env-file=/Users/example/ream/.env.local",
      "/Users/example/ream/scripts/nightly-import.ts",
      "--months", "3",
    ]);
    expect(out).toContain("<key>Hour</key>\n    <integer>2</integer>");
    expect(out).toContain("<key>Minute</key>\n    <integer>30</integer>");
    expect(out).toContain("<string>/Users/example/ream/.local-data/nightly-import.stderr.log</string>");
    expect(out).not.toContain("EnvironmentVariables");
  });

  it("escapes paths for XML", () => {
    expect(plist({ ...agent, root: "/tmp/a & <b>" })).toContain("<string>/tmp/a &amp; &lt;b&gt;</string>");
  });
});

describe("schedule", () => {
  let dir = "";
  let calls: string[][] = [];
  let printed: string[] = [];
  let fail: string[] = [];
  let output = "";

  const machine = (extra: Partial<Machine> = {}): Machine => ({
    platform: "darwin", root: join(dir, "ream"), node: "/opt/node/bin/node", home: join(dir, "home"), uid: 501,
    launchctl: (args) => {
      calls.push(args);
      return { ok: !fail.includes(args[0]), output };
    },
    print: (line) => void printed.push(line),
    ...extra,
  });
  const file = () => join(dir, "home", "Library", "LaunchAgents", `${LABEL}.plist`);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ream-agent-"));
    mkdirSync(join(dir, "ream", ".git"), { recursive: true });
    writeFileSync(join(dir, "ream", ".env.local"), "DATABASE_URL=not-in-the-plist\n");
    [calls, printed, fail, output] = [[], [], [], ""];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes the agent and loads it, with no value from the env file", () => {
    schedule(["install", "--hour", "4", "--months", "2"], machine());
    const written = readFileSync(file(), "utf8");
    expect(written).toContain("<integer>4</integer>");
    expect(strings(written)).toContain("--months");
    expect(written).not.toContain("not-in-the-plist");
    expect(calls).toEqual([["bootout", `gui/501/${LABEL}`], ["bootstrap", "gui/501", file()]]);
    expect(existsSync(join(dir, "ream", ".local-data"))).toBe(true);
    expect(printed[0]).toContain("every day at 04:00");
  });

  it("refuses to install from a git worktree", () => {
    rmSync(join(dir, "ream", ".git"), { recursive: true });
    writeFileSync(join(dir, "ream", ".git"), "gitdir: /elsewhere\n");
    expect(() => schedule(["install"], machine())).toThrow(/git worktree/);
    expect(existsSync(file())).toBe(false);
    expect(calls).toEqual([]);
  });

  it.each([
    [["install", "--hour", "24"], /--hour/],
    [["install", "--minute", "x"], /--minute/],
    [["install", "--months", "0"], /--months/],
    [["sometime"], /usage/],
    [[], /usage/],
  ])("refuses %j", (argv, message) => {
    expect(() => schedule(argv as string[], machine())).toThrow(message as RegExp);
    expect(calls).toEqual([]);
  });

  it("needs the env file, and macOS", () => {
    rmSync(join(dir, "ream", ".env.local"));
    expect(() => schedule(["install"], machine())).toThrow(".env.local");
    expect(() => schedule(["status"], machine({ platform: "linux" }))).toThrow(/macOS only/);
  });

  it("says when launchctl would not load it", () => {
    fail = ["bootstrap"];
    output = "Bootstrap failed: 5";
    expect(() => schedule(["install"], machine())).toThrow("Bootstrap failed: 5");
  });

  it("uninstalls, including when it was not loaded", () => {
    schedule(["install"], machine());
    fail = ["bootout", "print"];
    schedule(["uninstall"], machine());
    expect(existsSync(file())).toBe(false);
  });

  it("keeps the file when a loaded agent will not unload", () => {
    schedule(["install"], machine());
    fail = ["bootout"];
    expect(() => schedule(["uninstall"], machine())).toThrow(/could not unload/);
    expect(existsSync(file())).toBe(true);
  });

  it("reports status and the last log lines", () => {
    schedule(["status"], machine());
    expect(printed).toEqual(["Not installed."]);

    schedule(["install"], machine());
    writeFileSync(join(dir, "ream", ".local-data", "nightly-import.log"), "done: ok\n");
    printed = [];
    output = "\tstate = not running\n\tlast exit code = 0\n\tother = x\n";
    schedule(["status"], machine());
    expect(printed.slice(1, 4)).toEqual(["Loaded.", "state = not running", "last exit code = 0"]);
    expect(printed.at(-1)).toBe("  done: ok");

    printed = [];
    fail = ["print"];
    output = "";
    schedule(["status"], machine());
    expect(printed[1]).toBe("NOT loaded: run install again.");
  });
});
