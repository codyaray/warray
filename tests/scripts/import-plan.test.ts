import { describe, expect, it } from "vitest";
import { buildJobs, knownPropertyIds, MONTHLY_REPORTS, months, propertyIds, storeRun, takeImportLock } from "@/scripts/import-plan";

const plan = (extra: object = {}) => buildJobs({ group: "7", today: "2024-02-15", since: "2023-01", ...extra });
const monthly = (jobs: ReturnType<typeof plan>) => jobs.filter((j) => MONTHLY_REPORTS.includes(j.report));
const other = (jobs: ReturnType<typeof plan>) => jobs.filter((j) => !MONTHLY_REPORTS.includes(j.report));

describe("months", () => {
  it("runs from the first month through today's, across a year end and a leap February", () => {
    expect(months("2023-12", "2024-02-15")).toEqual([
      { ym: "2023-12", first: "2023-12-01", last: "2023-12-31" },
      { ym: "2024-01", first: "2024-01-01", last: "2024-01-31" },
      { ym: "2024-02", first: "2024-02-01", last: "2024-02-29" },
    ]);
  });

  it("keeps only the newest ones when asked, and never invents months before the first", () => {
    expect(months("2023-01", "2024-02-15", 3).map((m) => m.ym)).toEqual(["2023-12", "2024-01", "2024-02"]);
    expect(months("2024-02", "2024-02-15", 6).map((m) => m.ym)).toEqual(["2024-02"]);
  });
});

describe("buildJobs", () => {
  it("limits only the monthly reports", () => {
    const all = plan();
    const recent = plan({ lastMonths: 2 });
    expect(new Set(monthly(recent).map((j) => j.scope))).toEqual(new Set(["2024-01", "2024-02"]));
    expect(monthly(recent)).toHaveLength(2 * MONTHLY_REPORTS.length);
    expect(monthly(all)).toHaveLength(14 * MONTHLY_REPORTS.length);
    expect(other(recent)).toEqual(other(all));
  });

  it("keeps the whole window of work orders and the leasing reports on a short run", () => {
    const body = (report: string) => plan({ lastMonths: 1 }).find((j) => j.report === report)!.body;
    expect(body("work_order").status_date_range_from).toBe("2023-01-01");
    expect(body("rental_applications")).toMatchObject({ received_on_from: "2023-01-01", received_on_to: "2024-02-15" });
    expect(body("guest_cards")).toMatchObject({ received_on_from: "2023-01-01", received_on_to: "2024-02-15" });
    expect(body("showings")).toMatchObject({ showing_date_from: "2023-01-01", showing_date_to: "2024-05-15" });
  });

  it("asks for the group, dates the as-of reports today and can be narrowed to named reports", () => {
    const jobs = plan({ only: ["property_directory", "aged_receivables_detail", "delinquency"] });
    expect(jobs.map((j) => [j.report, j.scope])).toEqual([["property_directory", ""], ["aged_receivables_detail", "2024-02-15"], ["delinquency", "2024-02-15"]]);
    expect(jobs[0].body.properties).toEqual({ property_groups_ids: [7] });
  });
});

function fakeDb(answer: (sql: string) => unknown[] = () => []) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  return {
    calls,
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return { rows: answer(sql) };
    },
  };
}

describe("takeImportLock", () => {
  it("says whether this session got it", async () => {
    expect(await takeImportLock(fakeDb(() => [{ locked: true }]))).toBe(true);
    const db = fakeDb(() => [{ locked: false }]);
    expect(await takeImportLock(db)).toBe(false);
    expect(db.calls[0].sql).toContain("pg_try_advisory_lock");
  });
});

describe("property lists", () => {
  it("takes each property once and skips rows that name none", () => {
    expect(propertyIds([{ property_id: 1 }, { property_id: "2" }, { property_id: 1 }, { property_id: "" }, {}])).toEqual([1, 2]);
  });

  it("reads the group's last known list, or says it does not know", async () => {
    expect(await knownPropertyIds(fakeDb(() => [{ property_ids: ["1", "2"] }]), "org", "7")).toEqual([1, 2]);
    expect(await knownPropertyIds(fakeDb(), "org", "7")).toBeNull();
  });
});

const run = { id: "5", report: "loans", scope: "", pages: 1, fetched: 1, propertyIds: [1] };
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ h: `h${i}`, p: { property_id: 1 } }));

describe("storeRun", () => {
  it("stores the rows and marks the run ok in one transaction", async () => {
    const db = fakeDb();
    await storeRun(db, run, rows(501));
    const sql = db.calls.map((c) => c.sql.trim().split(/\s+/)[0]);
    expect(sql).toEqual(["begin", "insert", "insert", "update", "commit"]);
    expect(db.calls[3].params).toEqual(["5", 1, 1, [1]]);
  });

  it("leaves earlier rows alone when storing fails", async () => {
    const db = fakeDb((sql) => {
      if (sql.startsWith("update")) throw new Error("disk full");
      return [];
    });
    await expect(storeRun(db, run, rows(1))).rejects.toThrow("disk full");
    expect(db.calls.at(-1)!.sql).toBe("rollback");
    expect(db.calls.some((c) => c.sql === "commit")).toBe(false);
  });
});
