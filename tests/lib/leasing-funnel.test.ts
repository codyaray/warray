import { describe, expect, it } from "vitest";
import { funnelTotals, listedOn, stage, type FunnelUnit } from "@/lib/leasing-funnel";

const unit = (over: Partial<FunnelUnit> = {}): FunnelUnit => ({
  property_name: "1 Example St", unit_name: "unit-101", rent_roll_status: "Vacant-Unrented", advertised_rent: 1000, days_vacant: 10,
  posted_to_website: false, posted_to_internet: false, leads: 0, showings: 0, showings_completed: 0, showings_canceled: 0,
  last_showing_at: null, next_showing_at: null, applications: 0, applications_open: 0, applications_screened: 0,
  applications_approved: 0, open_status: null, ...over,
});

describe("listedOn", () => {
  it("names where AppFolio posted the unit", () => {
    expect(listedOn(unit())).toBe("No");
    expect(listedOn(unit({ posted_to_website: true }))).toBe("Website");
    expect(listedOn(unit({ posted_to_internet: true }))).toBe("Internet");
    expect(listedOn(unit({ posted_to_website: true, posted_to_internet: true }))).toBe("Website + internet");
  });
});

describe("stage", () => {
  it.each<[Partial<FunnelUnit>, string]>([
    [{}, "Not listed"],
    [{ posted_to_website: true }, "Listed, no leads"],
    [{ leads: 2 }, "Leads"],
    [{ leads: 2, showings: 1 }, "Showing"],
    [{ next_showing_at: "2999-01-01T17:00:00Z" }, "Showing"],
    [{ showings: 1, applications: 1 }, "All applications closed"],
    [{ applications: 2, applications_open: 1, open_status: "Decision Pending" }, "Application: Decision Pending"],
    [{ applications: 1, applications_open: 1 }, "Application: open"],
    [{ applications: 2, applications_open: 1, applications_approved: 1 }, "Application approved"],
  ])("%o is %s", (over, expected) => {
    expect(stage(unit(over))).toBe(expected);
  });
});

describe("funnelTotals", () => {
  it("adds the units up and takes the latest showing", () => {
    expect(funnelTotals([
      unit({ posted_to_website: true, leads: 2, showings: 3, showings_canceled: 2, showings_completed: 1, last_showing_at: "2000-02-01T17:00:00Z", applications: 1, applications_open: 1 }),
      unit({ leads: 1, showings: 1, last_showing_at: "2000-03-01T17:00:00Z", applications: 2, applications_screened: 2, applications_approved: 1 }),
      unit(),
    ])).toEqual({ units: 3, listed: 1, leads: 3, showings: 4, canceled: 2, completed: 1, lastShowing: "2000-03-01T17:00:00Z", applications: 3, open: 1, screened: 2, approved: 1 });
  });

  it("is all zeros with nothing to fill", () => {
    expect(funnelTotals([])).toMatchObject({ units: 0, showings: 0, lastShowing: null });
  });
});
