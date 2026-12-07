import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A new page or server action that forgets to ask who is asking would be open to every role. This reads the source,
// which is the only way to cover files that do not exist yet.
const APP = path.resolve(import.meta.dirname, "../../../src/app");
const files = (readdirSync(APP, { recursive: true }) as string[]).map((f) => f.split(path.sep).join("/"));
const source = (f: string) => readFileSync(path.join(APP, f), "utf8");

// Seen before signing in, or when there is nothing to see.
const OPEN_PAGES = ["no-access/page.tsx", "login/page.tsx", "auth/confirm/page.tsx"];
// Not tied to a permission: a display preference, the switcher (which checks membership itself) and signing in.
const OPEN_ACTIONS = ["actions/nav-mode.ts", "actions/session.ts", "login/actions.ts"];

describe("access guards", () => {
  const pages = files.filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f) && !OPEN_PAGES.includes(f));
  it.each(pages)("%s checks access", (f) => {
    expect(source(f)).toMatch(/await require(Permission|Session)\(/);
  });

  const actions = files.filter((f) => /\.tsx?$/.test(f) && /^["']use server["']/.test(source(f)) && !OPEN_ACTIONS.includes(f));
  it.each(actions)("%s writes only through write(), which checks access", (f) => {
    expect(source(f)).toMatch(/await write\("/);
    expect(source(f)).not.toMatch(/db-core|new pg\./);
  });
});
