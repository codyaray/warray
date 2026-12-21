import { beforeEach, describe, expect, it, vi } from "vitest";
import { startImport } from "@/lib/start-import";

const { spawn, unref, on } = vi.hoisted(() => ({ spawn: vi.fn(), unref: vi.fn(), on: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn }));

describe("startImport", () => {
  beforeEach(() => {
    spawn.mockReset().mockReturnValue({ unref, on });
    unref.mockReset();
    on.mockReset();
  });

  it("runs the importer for one organization, detached from the request", () => {
    startImport("org-1", false, "/app");
    expect(spawn).toHaveBeenCalledWith(process.execPath, ["/app/scripts/nightly-import.ts", "--org-id", "org-1"],
      { cwd: "/app", detached: true, stdio: "ignore" });
    expect(unref).toHaveBeenCalled();
  });

  it("asks for the full history when told to", () => {
    startImport("org-1", true, "/app");
    expect(spawn.mock.calls[0][1]).toEqual(["/app/scripts/nightly-import.ts", "--org-id", "org-1", "--full"]);
  });

  it("does not crash the app when the importer cannot start", () => {
    startImport("org-1", false, "/app");
    expect(on).toHaveBeenCalledWith("error", expect.any(Function));
    expect(() => on.mock.calls[0][1](new Error("ENOENT"))).not.toThrow();
  });
});
