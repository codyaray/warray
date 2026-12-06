import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

// Same shape as Hedgie Hub's config/vitest.mts (unit project only: REAM has no integration tests yet). Tests that render
// declare `// @vitest-environment jsdom`, as in Hub; unit tests run in a zone far from UTC so code that leans on the
// machine's zone fails here instead of in production.
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./tests/setup.ts", "./tests/setup-jsdom.ts"],
    testTimeout: 15_000,
    env: { TZ: process.env.UNIT_TEST_TZ ?? "Pacific/Auckland" },
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
  resolve: {
    alias: [
      { find: /^@\/(config|scripts|tests)\//, replacement: path.resolve(import.meta.dirname, "..") + "/$1/" },
      { find: "@", replacement: path.resolve(import.meta.dirname, "..", "src") },
    ],
  },
});
