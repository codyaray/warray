import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveAppFolioCredentials } from "@/app/settings/appfolio/actions";

const { queries, requirePermission } = vi.hoisted(() => ({ queries: vi.fn(), requirePermission: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requirePermission }));
vi.mock("@/lib/db-core", () => ({ inOrg: (_kind: string, orgId: string, fn: (db: unknown) => unknown) => fn({ query: (...a: unknown[]) => queries(orgId, ...a) }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const GOOD = { subdomain: "Example", client_id: "fake-id", client_secret: "fake-secret" };

describe("saving AppFolio credentials", () => {
  beforeEach(() => {
    queries.mockReset();
    requirePermission.mockReset().mockResolvedValue({ orgId: "org-1" });
  });

  it("saves in the current organization, for someone who may manage it", async () => {
    await expect(saveAppFolioCredentials(form(GOOD))).rejects.toThrow("redirect:/settings/appfolio?result=saved");
    expect(requirePermission).toHaveBeenCalledWith("org.manage");
    expect(queries).toHaveBeenCalledWith("org-1", "select app.set_appfolio_credentials($1, $2, $3)", ["example", "fake-id", "fake-secret"]);
  });

  it("refuses someone who may not", async () => {
    requirePermission.mockRejectedValue(new Error("redirect:/no-access"));
    await expect(saveAppFolioCredentials(form(GOOD))).rejects.toThrow("redirect:/no-access");
    expect(queries).not.toHaveBeenCalled();
  });

  it.each([
    ["a host elsewhere", { ...GOOD, subdomain: "evil.test/" }],
    ["no secret", { ...GOOD, client_secret: "" }],
    ["an empty form", {}],
  ])("saves nothing for %s, and puts no value in the address", async (_name, fields) => {
    await expect(saveAppFolioCredentials(form(fields))).rejects.toThrow(/^redirect:\/settings\/appfolio\?result=invalid$/);
    expect(queries).not.toHaveBeenCalled();
  });
});
