import { beforeEach, describe, expect, it, vi } from "vitest";
import { addNote, setNoteDone } from "@/app/owner/actions";

const query = vi.fn();
const write = vi.fn(async (_permission: string, fn: (db: { query: typeof query }) => Promise<unknown>) => fn({ query }));
vi.mock("@/lib/db-write", () => ({ write: (p: string, fn: never) => write(p, fn) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

beforeEach(() => vi.clearAllMocks());

describe("owner notes", () => {
  it.each([
    ["g:2", "app.property_groups", 2],
    ["p:3", "silver.properties", 3],
    ["u:4", "silver.units", 4],
  ])("saves a note about %s, taken from the organization's own %s", async (about, source, id) => {
    await addNote(form({ about, section: "updates", body: "  Roof inspection booked  " }));
    expect(write.mock.calls[0][0]).toBe("owner.write");
    expect(query.mock.calls[0][0]).toContain(source);
    expect(query.mock.calls[0][1]).toEqual(["updates", "Roof inspection booked", id]);
  });

  it("writes nothing for an empty note, an unknown section or an unreadable subject", async () => {
    await addNote(form({ about: "p:1", section: "updates", body: "   " }));
    await addNote(form({ about: "p:1", section: "gossip", body: "x" }));
    await addNote(form({ about: "nobody", section: "updates", body: "x" }));
    await addNote(new FormData());
    expect(write).not.toHaveBeenCalled();
  });

  it("marks a note done and opens it again", async () => {
    await setNoteDone(form({ id: "9", done: "1" }));
    await setNoteDone(form({ id: "9", done: "0" }));
    expect(query.mock.calls.map((c) => c[1])).toEqual([[9, true], [9, false]]);
  });

  it("ignores a bad note id", async () => {
    await setNoteDone(form({ id: "abc", done: "1" }));
    await setNoteDone(new FormData());
    expect(write).not.toHaveBeenCalled();
  });
});
