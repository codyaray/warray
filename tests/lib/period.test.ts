import { describe, expect, it } from "vitest";
import { parsePeriod, periodOptions } from "@/lib/period";

const now = new Date("2026-12-21T12:00:00Z");

describe("parsePeriod", () => {
  it("t3 is the last three closed months", () => {
    expect(parsePeriod("t3", now)).toMatchObject({ id: "t3", from: "2026-09-01", to: "2026-12-01", months: 3, label: "Last 3 months to Nov 2026" });
  });
  it("ytd runs from January to the last closed month", () => {
    expect(parsePeriod("ytd", now)).toMatchObject({ from: "2026-01-01", to: "2026-12-01", months: 11 });
  });
  it("offers t3 in the picker", () => {
    expect(periodOptions(now).some((o) => o.id === "t3")).toBe(true);
  });
});
