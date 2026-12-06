import { fileURLToPath } from "node:url";

// Same shape as Hedgie Hub's postcss.config.mjs: Tailwind reads config/tailwind.ts.
const tailwindConfig = fileURLToPath(new URL("./config/tailwind.ts", import.meta.url));

/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    tailwindcss: { config: tailwindConfig },
    autoprefixer: {},
  },
};

export default config;
