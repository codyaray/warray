import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCKED_EXIT, MONTHLY_REPORTS } from "@/scripts/import-plan";
import { appendLog, importArgs, notifyMac, parseOptions, planNight, rotate, runNightly, summarize, type Target } from "@/scripts/nightly";

const options = parseOptions([]);
const ORG_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("parseOptions", () => {
  it("has defaults", () => {
    expect(options).toEqual({ months: 3, fullEveryDays: 7, since: undefined, full: false, allowRemote: false, orgId: undefined });
  });

  it("reads each option", () => {
    expect(parseOptions(["--months", "6", "--full-every-days", "14", "--since", "2019-01", "--full", "--allow-remote", "--org-id", ORG_ID]))
      .toEqual({ months: 6, fullEveryDays: 14, since: "2019-01", full: true, allowRemote: true, orgId: ORG_ID });
  });

  it.each([["--months", "0"], ["--months", "x"], ["--full-every-days", "-1"], ["--since", "2019"], ["--months"], ["--org-id", "example"]])("refuses %s %s", (...argv) => {
    expect(() => parseOptions(argv)).toThrow(argv[0]);
  });
});

describe("importArgs", () => {
  const target = { org: "example", group: "7", full: false };

  it("limits an ordinary night to recent months and never passes --since by itself", () => {
    expect(importArgs(target, options)).toEqual(["--org", "example", "--group", "7", "--months", "3"]);
  });

  it("asks for everything on a full night, and hands on what was given", () => {
    expect(importArgs({ ...target, full: true }, parseOptions(["--since", "2019-01", "--allow-remote"])))
      .toEqual(["--org", "example", "--group", "7", "--since", "2019-01", "--allow-remote"]);
  });
});

// Two organizations with credentials; "other" has no groups. `fresh` is how many older (report, month) pairs worked lately.
function fakeDb(fresh: Record<string, number>) {
  const asked: unknown[][] = [];
  return {
    asked,
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes("from app.orgs")) return { rows: [{ id: "id-1", slug: "example" }, { id: "id-2", slug: "other" }] };
      if (sql.includes("app.property_groups")) return { rows: params[0] === "id-1" ? [{ group_id: "7" }, { group_id: "8" }] : [] };
      asked.push(params);
      return { rows: [{ n: fresh[params[1] as string] }] };
    },
  };
}

describe("planNight", () => {
  const since = parseOptions(["--since", "2023-10"]);
  // 2023-10 to 2024-02 with the last 3 left to the nightly run: two older months.
  const complete = 2 * MONTHLY_REPORTS.length;

  it("gives a full run to a group with any older month that has not worked lately", async () => {
    const db = fakeDb({ "7": complete, "8": complete - 1 });
    await expect(planNight(db, "2024-02-15", since)).resolves.toEqual({
      targets: [{ org: "example", group: "7", full: false }, { org: "example", group: "8", full: true }],
      withoutGroups: ["other"],
    });
    expect(db.asked[0]).toEqual(["id-1", "7", MONTHLY_REPORTS, ["2023-10", "2023-11"], 7]);
  });

  it("plans only the organization asked for, when one is", async () => {
    const plan = await planNight(fakeDb({}), "2024-02-15", { ...since, orgId: "id-2" });
    expect(plan.targets).toEqual([]);
    expect(plan.withoutGroups).toEqual(["other"]);
  });

  it("forces a full run with --full, and needs none when every month is a recent one", async () => {
    const forced = await planNight(fakeDb({}), "2024-02-15", { ...since, full: true });
    expect(forced.targets.map((t) => t.full)).toEqual([true, true]);
    const db = fakeDb({});
    const young = await planNight(db, "2024-02-15", parseOptions(["--since", "2024-01"]));
    expect(young.targets.map((t) => t.full)).toEqual([false, false]);
    expect(db.asked).toEqual([]);
  });
});

describe("summarize", () => {
  it("counts calls and rows and names failed calls", () => {
    const out = "2 calls planned\n[1/3] rent_roll -: 40 rows\n[2/3] loans -: 2 rows, 1 dropped (other properties)\n[3/3] general_ledger 2024-01: FAILED HTTP 429";
    expect(summarize(1, out)).toEqual({ calls: 3, rows: 42, failed: ["general_ledger 2024-01 (HTTP 429)"], problem: null });
  });

  it("never copies an unrecognized message, which can quote a row", () => {
    const s = summarize(1, '[1/1] rent_roll -: FAILED invalid input syntax for type bigint: "Ada Example"');
    expect(s.failed).toEqual(["rent_roll - (error)"]);
    const crash = summarize(1, 'error: invalid input syntax: "Ada Example"\n    at somewhere');
    expect(crash.problem).toBe("the importer stopped (exit 1); run it by hand to see why");
  });

  it("explains a locked importer and the importer's own refusals", () => {
    expect(summarize(LOCKED_EXIT, "").problem).toMatch(/Another AppFolio import is running/);
    expect(summarize(1, "No property_directory rows loaded: refusing to continue").problem).toMatch(/^No property_directory/);
    expect(summarize(null, "").problem).toContain("exit null");
    expect(summarize(0, "[1/1] loans -: 0 rows").problem).toBeNull();
  });
});

describe("runNightly", () => {
  const targets: Target[] = [{ org: "example", group: "7", full: false }, { org: "example", group: "8", full: true }];

  function deps(results: Record<string, { code: number; output: string } | Error>) {
    const lines: string[] = [];
    const told: string[] = [];
    const ran: string[][] = [];
    return {
      lines, told, ran,
      plan: async () => ({ targets, withoutGroups: ["other"] }),
      runImport: async (args: string[]) => {
        ran.push(args);
        const r = results[args[3]];
        if (r instanceof Error) throw r;
        return r;
      },
      log: (l: string) => void lines.push(l),
      notify: (m: string) => void told.push(m),
    };
  }
  const ok = { code: 0, output: "[1/1] loans -: 5 rows" };

  it("exits 0 and stays quiet when every group works", async () => {
    const d = deps({ "7": ok, "8": ok });
    expect(await runNightly(d, options)).toBe(0);
    expect(d.told).toEqual([]);
    expect(d.lines).toEqual([
      "other: skipped, no property groups (app.property_groups)",
      "start: 2 property groups",
      "example group 7 (recent months): ok, 1 calls, 5 rows",
      "example group 8 (full history): ok, 1 calls, 5 rows",
      "done: ok",
    ]);
  });

  it("carries on after a group fails, then exits 1 and notifies once", async () => {
    const d = deps({ "7": { code: 1, output: "[1/1] loans -: FAILED fetch failed" }, "8": ok });
    expect(await runNightly(d, options)).toBe(1);
    expect(d.ran.map((a) => a[3])).toEqual(["7", "8"]);
    expect(d.lines).toContain("example group 7 (recent months): FAILED 1 of 1 calls, 0 rows: loans - (fetch failed)");
    expect(d.told).toEqual(["Nightly import: 1 of 2 property groups failed. See .local-data/nightly-import.log."]);
  });

  it("survives an importer that cannot start, and shortens a long list of failures", async () => {
    const many = Array.from({ length: 12 }, (_, i) => `[${i + 1}/12] general_ledger 2024-${i + 1}: FAILED HTTP 500`).join("\n");
    const d = deps({ "7": Object.assign(new Error("x"), { code: "ENOENT" }), "8": { code: 1, output: many } });
    expect(await runNightly(d, options)).toBe(1);
    expect(d.lines).toContain("example group 7 (recent months): FAILED after 0 calls, 0 rows: could not start the importer: ENOENT");
    expect(d.lines.some((l) => l.endsWith(", and 2 more"))).toBe(true);
  });

  it("reports a database it cannot reach", async () => {
    const d = deps({});
    d.plan = async () => {
      throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    };
    expect(await runNightly(d, options)).toBe(1);
    expect(d.lines).toEqual(["FAILED to read the database: ECONNREFUSED connect ECONNREFUSED"]);
    expect(d.told).toEqual(["Nightly import could not reach the database. Is Supabase running?"]);
  });

  it("treats a night with nothing to import as a failure", async () => {
    const d = deps({});
    d.plan = async () => ({ targets: [], withoutGroups: [] });
    expect(await runNightly(d, options)).toBe(1);
    expect(d.told[0]).toContain("nothing to import");
  });
});

describe("log", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("creates its folder and keeps at most one older copy", () => {
    dir = mkdtempSync(join(tmpdir(), "ream-log-"));
    const path = join(dir, "sub", "nightly.log");
    rotate(path); // nothing there yet
    for (let i = 0; i < 20; i++) appendLog(path, `line ${i}`, 100);
    expect(statSync(path).size).toBeLessThan(200);
    expect(statSync(`${path}.1`).size).toBeLessThan(200);
    expect(readFileSync(path, "utf8")).toMatch(/^\d{4}-\d\d-\d\dT\S+ line \d+\n/);
    expect(() => rotate(join(path, "not-a-folder"))).toThrow();
  });
});

describe("notifyMac", () => {
  it("passes the text as an argument on a Mac, and does nothing elsewhere", () => {
    const exec = vi.fn();
    notifyMac('a "quoted" message', exec, "linux");
    expect(exec).not.toHaveBeenCalled();
    notifyMac('a "quoted" message', exec, "darwin");
    expect(exec.mock.calls[0][0]).toBe("/usr/bin/osascript");
    expect(exec.mock.calls[0][1].at(-1)).toBe('a "quoted" message');
  });

  it("does not fail the run when the notification cannot be shown", () => {
    expect(() => notifyMac("x", () => { throw new Error("no display"); }, "darwin")).not.toThrow();
  });
});
