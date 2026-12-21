import { describe, expect, it, vi } from "vitest";
import { IMPORT_LOCK_KEY, importIsRunning } from "@/lib/import-lock";

describe("importIsRunning", () => {
  it.each([[true, true], [false, false]])("reports running=%s", async (running, expected) => {
    const query = vi.fn().mockResolvedValue({ rows: [{ running }] });
    await expect(importIsRunning({ query })).resolves.toBe(expected);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("pg_advisory_unlock"), [IMPORT_LOCK_KEY]);
  });
});
