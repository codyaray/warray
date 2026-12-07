import { describe, expect, it } from "vitest";
import { fmt } from "@/lib/format";
import { jobGap } from "@/lib/job-gap";

describe("jobGap", () => {
  it("is fully explained when the unbilled work orders make up the difference", () => {
    expect(jobGap(1000.1, 1300.3, [{ amount: 100.1 }, { amount: 200.1 }])).toEqual({ gap: 300.2, listed: 300.2, unexplained: 0 });
  });

  it("reports what is left over, in either direction", () => {
    expect(jobGap(1000, 1500, [{ amount: 200 }]).unexplained).toBe(300);
    expect(jobGap(1000, 1000, [{ amount: 200 }]).unexplained).toBe(-200);
  });
});

describe("usd2", () => {
  it("keeps cents", () => {
    expect(fmt(1234.5, "usd2")).toBe("$1,234.50");
    expect(fmt(-0.37, "usd2")).toBe("-$0.37");
  });
});
