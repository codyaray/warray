// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ImportPage from "@/app/data/import/page";

const { query, requirePermission, importIsRunning } = vi.hoisted(() => ({
  query: vi.fn(), requirePermission: vi.fn(), importIsRunning: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requirePermission }));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/lib/db-core", () => ({ inOrg: (_k: string, _o: string, fn: (db: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/import-lock", () => ({ importIsRunning }));
vi.mock("@/app/data/import/actions", () => ({ runImport: vi.fn() }));
vi.mock("@/app/data/import/AutoRefresh", () => ({ default: () => <div data-testid="auto-refresh" /> }));

const SUMMARY = [{ last_ok: "2000-01-02 03:04", failed_last_day: 0, ok_last_day: 12 }];
const show = async (result?: string) => render(await ImportPage({ searchParams: Promise.resolve({ result }) }));

describe("Import data page", () => {
  beforeEach(() => {
    requirePermission.mockReset().mockResolvedValue({ orgId: "org-1" });
    importIsRunning.mockReset().mockResolvedValue(false);
    query.mockReset().mockImplementation(async (sql: string) =>
      sql.includes("from bronze.sync_runs order") ? [{ report: "rent_roll", scope: "", status: "ok", rows_fetched: 5, started: "2000-01-02 03:04:05", seconds: 3 }] : SUMMARY);
  });

  it("offers both imports and lists recent calls when idle", async () => {
    await show();
    expect(requirePermission).toHaveBeenCalledWith("data.import");
    expect(screen.getByRole("button", { name: "Pull latest from AppFolio" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reload full history" })).toBeEnabled();
    expect(screen.getByText("rent_roll")).toBeInTheDocument();
    expect(screen.getByText("2000-01-02 03:04 UTC")).toBeInTheDocument();
    expect(screen.queryByTestId("auto-refresh")).toBeNull();
  });

  it("disables the buttons and refreshes itself while an import runs", async () => {
    importIsRunning.mockResolvedValue(true);
    await show();
    expect(screen.getByRole("button", { name: /Import running/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reload full history" })).toBeDisabled();
    expect(screen.getByTestId("auto-refresh")).toBeInTheDocument();
  });

  it.each([["started", "Import started."], ["busy", "Not started."]])("explains the result %s", async (result, text) => {
    await show(result);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("shows nothing to someone who may not import", async () => {
    requirePermission.mockRejectedValue(new Error("redirect:/no-access"));
    await expect(show()).rejects.toThrow("redirect:/no-access");
    expect(query).not.toHaveBeenCalled();
  });
});
