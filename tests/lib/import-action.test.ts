import { beforeEach, describe, expect, it, vi } from "vitest";
import { runImport } from "@/app/data/import/actions";

const { requirePermission, importIsRunning, startImport } = vi.hoisted(() => ({
  requirePermission: vi.fn(), importIsRunning: vi.fn(), startImport: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requirePermission }));
vi.mock("@/lib/db-core", () => ({ inOrg: (_k: string, _o: string, fn: (db: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/import-lock", () => ({ importIsRunning }));
vi.mock("@/lib/start-import", () => ({ startImport }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const form = (mode?: string) => {
  const f = new FormData();
  if (mode) f.set("mode", mode);
  return f;
};

describe("starting an import", () => {
  beforeEach(() => {
    requirePermission.mockReset().mockResolvedValue({ orgId: "org-1" });
    importIsRunning.mockReset().mockResolvedValue(false);
    startImport.mockReset();
  });

  it("starts the recent-months import for the current organization", async () => {
    await expect(runImport(form("recent"))).rejects.toThrow("redirect:/data/import?result=started");
    expect(requirePermission).toHaveBeenCalledWith("data.import");
    expect(startImport).toHaveBeenCalledWith("org-1", false);
  });

  it("starts the full history only when asked", async () => {
    await expect(runImport(form("full"))).rejects.toThrow("result=started");
    expect(startImport).toHaveBeenCalledWith("org-1", true);
  });

  it("treats a missing or odd mode as recent", async () => {
    await expect(runImport(form("everything"))).rejects.toThrow("result=started");
    expect(startImport).toHaveBeenCalledWith("org-1", false);
  });

  it("starts nothing while another import runs", async () => {
    importIsRunning.mockResolvedValue(true);
    await expect(runImport(form())).rejects.toThrow("redirect:/data/import?result=busy");
    expect(startImport).not.toHaveBeenCalled();
  });

  it("refuses someone who may not import", async () => {
    requirePermission.mockRejectedValue(new Error("redirect:/no-access"));
    await expect(runImport(form())).rejects.toThrow("redirect:/no-access");
    expect(startImport).not.toHaveBeenCalled();
  });
});
