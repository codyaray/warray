import { jobTypeLabel, NO_JOB } from "@/lib/job-types";
import { costTypeHref, foldSeries, OTHER_SERIES, parseView } from "@/lib/pnl-view";

describe("parseView", () => {
  it("defaults to AppFolio categories", () => {
    expect(parseView(undefined)).toBe("category");
    expect(parseView("nonsense")).toBe("category");
    expect(parseView("cost")).toBe("cost");
  });
});

describe("costTypeHref", () => {
  it("keeps the period, scope and job, and encodes the type", () => {
    const url = new URL(costTypeHref("Capital & improvements", { period: "y25", e: "p:1", job: "turn" }), "http://x");
    expect(url.pathname).toBe("/costs/detail");
    expect(Object.fromEntries(url.searchParams)).toEqual({ type: "Capital & improvements", class: "opex", period: "y25", e: "p:1", job: "turn" });
  });
  it("leaves out an unset scope and job", () => {
    expect(costTypeHref("Water", { period: "t12" })).toBe("/costs/detail?type=Water&class=opex&period=t12");
  });
});

describe("foldSeries", () => {
  const rows = [{ month: "2020-01", a: 5, b: 40, c: 1, d: 3 }, { month: "2020-02", a: 5, b: 0, c: 1, d: null }];

  it("orders by size and keeps everything when it fits", () => {
    expect(foldSeries(rows, ["a", "b", "c", "d"]).series.map((s) => s.key)).toEqual(["b", "a", "d", "c"]);
  });

  it("adds the smallest groups into one series without changing the totals", () => {
    const out = foldSeries(rows, ["a", "b", "c", "d"], 3);
    expect(out.series.map((s) => s.key)).toEqual(["b", "a", OTHER_SERIES]);
    expect(out.rows.map((r) => (r as Record<string, unknown>)[OTHER_SERIES])).toEqual([4, 1]);
  });
});

describe("jobTypeLabel", () => {
  it("names job types and lines with no job", () => {
    expect(jobTypeLabel("turn")).toBe("Unit turn");
    expect(jobTypeLabel(NO_JOB)).toBe("No job");
  });
});
