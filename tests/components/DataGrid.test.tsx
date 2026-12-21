// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataGrid, type GridRow } from "@/components/DataGrid";

const rows = (n: number): GridRow[] => Array.from({ length: n }, (_, i) => ({ cells: { name: { t: `Account ${i + 1}`, s: i + 1 } } }));
const columns = [{ key: "name", label: "Name" }];

describe("DataGrid", () => {
  it("renders every row of a plain table, which has no pager to reach the rest", () => {
    render(<DataGrid columns={columns} rows={rows(120)} plain />);
    expect(screen.getByText("Account 120")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(121);
  });

  it("pages a standard table past the page size", () => {
    render(<DataGrid columns={columns} rows={rows(120)} />);
    expect(screen.queryByText("Account 120")).toBeNull();
    expect(screen.getByText("Account 1")).toBeTruthy();
  });
});
