import { describe, expect, it } from "vitest";
import { envValue, withEnv, vaultKey } from "@/scripts/env-file";

describe("env file", () => {
  const text = "# local\nDATABASE_URL=postgres://a\nOTHER=1\n";

  it("replaces a key, appends a new one and leaves the rest", () => {
    expect(withEnv(text, { DATABASE_URL: "postgres://b", APP_DATABASE_URL: "postgres://c" }))
      .toBe("# local\nDATABASE_URL=postgres://b\nOTHER=1\nAPP_DATABASE_URL=postgres://c\n");
  });

  it("starts an empty file without a blank line", () => {
    expect(withEnv("", { A: "1" })).toBe("A=1\n");
  });

  it("does not mistake a longer key for a shorter one, and treats an empty value as unset", () => {
    expect(envValue(text, "URL")).toBeUndefined();
    expect(envValue("APP_DATABASE_URL=\n", "APP_DATABASE_URL")).toBeUndefined();
    expect(envValue(text, "DATABASE_URL")).toBe("postgres://a");
  });
});

describe("vaultKey", () => {
  const random = () => "new-key";

  it("keeps a key already set, even with secrets stored", () => {
    expect(vaultKey([undefined, "mine"], 3, random)).toEqual({ key: "mine", created: false });
  });

  it("makes one while nothing is stored", () => {
    expect(vaultKey([undefined, undefined], 0, random)).toEqual({ key: "new-key", created: true });
  });

  it("makes none when it could not read what is already stored", () => {
    expect(vaultKey([undefined], 1, random)).toEqual({ created: false });
  });
});
