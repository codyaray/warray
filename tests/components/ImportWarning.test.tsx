// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ImportWarning } from "@/components/ImportWarning";
import { STALE_AFTER_HOURS } from "@/lib/metrics/import-health";

const state = vi.hoisted(() => ({ row: { last_ok: "2024-01-01 02:15 UTC", stale: false, failed: [] as string[] }, params: [] as unknown[] }));
vi.mock("@/lib/db", () => ({
  query: async (_sql: string, params: unknown[]) => {
    state.params = params;
    return [state.row];
  },
}));

beforeEach(() => {
  state.row = { last_ok: "2024-01-01 02:15 UTC", stale: false, failed: [] };
});

describe("ImportWarning", () => {
  it("shows nothing after a recent, clean import", async () => {
    expect(await ImportWarning({ roles: ["admin"] })).toBeNull();
    expect(state.params).toEqual([STALE_AFTER_HOURS]);
  });

  it("says when the last successful import was", async () => {
    state.row.stale = true;
    render(await ImportWarning({ roles: ["admin"] }));
    expect(screen.getByText(/last successful import was 2024-01-01 02:15 UTC/)).toBeInTheDocument();
    expect(screen.queryByText(/failed for/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Data coverage" })).toHaveAttribute("href", "/data");
  });

  it("names the failed reports, without a link for someone who cannot open the data page", async () => {
    state.row.failed = ["aged_receivables_detail", "rent_roll"];
    render(await ImportWarning({ roles: ["leasing_agent"] }));
    expect(screen.getByText(/failed for: aged receivables detail, rent roll\./)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("says when nothing has ever been imported", async () => {
    state.row = { last_ok: null as unknown as string, stale: true, failed: [] };
    render(await ImportWarning({ roles: ["admin"] }));
    expect(screen.getByText(/Nothing has been imported yet/)).toBeInTheDocument();
  });
});
