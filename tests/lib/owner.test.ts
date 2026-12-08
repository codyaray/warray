import { describe, expect, it } from "vitest";
import { can, ROLES } from "@/lib/auth/permissions";
import { coverStatus } from "@/lib/cover";
import { cashByEntity, isSection, latestTags, parseTarget, unitComment, type Note } from "@/lib/owner";
import { navFor } from "@/lib/site-pages";

describe("cash by owner entity", () => {
  const cash = [
    { property_id: 1, operating: -500, monthly_need: 1000 },
    { property_id: 2, operating: 2500.1, monthly_need: 1000 },
    { property_id: 3, operating: 9000.2, monthly_need: 1000 },
    { property_id: 4, operating: 10, monthly_need: 0 },
  ];
  const entities = [
    { property_id: 1, entity: "Example LLC", building: "1 Example St", unpaid_bills: 0 },
    { property_id: 2, entity: "Example LLC", building: "2 Example St", unpaid_bills: 1000.1 },
    { property_id: 3, entity: "Sample LLC", building: "3 Example St", unpaid_bills: 0 },
  ];

  it("nets the buildings of one entity and takes unpaid bills out of cover", () => {
    expect(cashByEntity(cash, entities)[0]).toEqual({ entity: "Example LLC", buildings: 2, operating: 2000.1, unpaid_bills: 1000.1, after_bills: 1000, monthly_need: 2000, cover: 0.5 });
  });

  it("puts the thinnest cover first and entities with no spending history last", () => {
    expect(cashByEntity(cash, entities).map((e) => [e.entity, e.cover === null])).toEqual([["Example LLC", false], ["3 Example St", false], ["No owner entity", true]]);
  });

  it("is empty with no buildings", () => expect(cashByEntity([], [])).toEqual([]));

  it("grades cover", () => {
    expect([coverStatus(null), coverStatus(0.5), coverStatus(1.5), coverStatus(3)]).toEqual([undefined, "serious", "warning", "good"]);
  });
});

describe("notes", () => {
  it("reads what a note is about and refuses anything else", () => {
    expect(parseTarget("g:7")).toEqual({ kind: "group", id: 7 });
    expect(parseTarget("p:12")).toEqual({ kind: "property", id: 12 });
    expect(parseTarget("u:3")).toEqual({ kind: "unit", id: 3 });
    for (const bad of ["", "x:1", "p:0", "p:-1", "p:1;drop", "p:", "u:1.5"]) expect(parseTarget(bad)).toBeNull();
  });

  it("knows its sections", () => {
    expect(isSection("leasing")).toBe(true);
    for (const bad of ["other", "toString", null]) expect(isSection(bad)).toBe(false);
  });

  it("shows a unit only its own open notes for that section", () => {
    const note = (over: Partial<Note>): Note => ({ id: 1, section: "leasing", unit_id: 5, about: "", body: "a", written_on: "2000-01-01", done_on: null, ...over });
    const notes = [note({ body: "newest" }), note({ body: "older" }), note({ body: "done", done_on: "2000-01-02" }), note({ body: "other unit", unit_id: 6 }), note({ body: "other section", section: "delinquency" })];
    expect(unitComment(notes, "leasing", 5)).toBe("newest · older");
    expect(unitComment(notes, "leasing", null)).toBe("");
  });
});

it("keeps the owner view to admins and asset managers", () => {
  for (const role of ROLES) {
    const allowed = role === "admin" || role === "asset_manager";
    expect(can([role], "owner.read")).toBe(allowed);
    expect(can([role], "owner.write")).toBe(allowed);
    expect(navFor([role]).some((g) => g.items.some((i) => i.href === "/owner"))).toBe(allowed);
  }
});

it("shows the latest tags and counts the rest", () => {
  expect(latestTags("a, b, c, d, e")).toBe("c, d, e (+2 earlier)");
  expect(latestTags("a,b")).toBe("a, b");
  expect(latestTags(null)).toBe("");
});
