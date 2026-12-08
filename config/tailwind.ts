import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";
import containerQueries from "@tailwindcss/container-queries";
import plugin from "tailwindcss/plugin";

/**
 * Same structure as Hedgie Hub's config/tailwind.ts, so components copied from Hub work unchanged: the same token names
 * (`plum` for the accent, `canvas` for the page, named z-layers, container sizes, the `fine-pointer` variant), with REAM's
 * own colours. The accent scale is the validated chart blue ramp; `plum` is an alias kept so Hub's class names resolve.
 * When the shared components move to a package, the alias goes and both apps name the token `accent`.
 */
const accent = {
  50: "#eff6fe",
  100: "#dbeafd",
  200: "#bfdafb",
  300: "#93c3f8",
  400: "#5da3f2",
  500: "#338ced",
  600: "#257de0",
  700: "#1b64be",
  800: "#1757ac",
  900: "#0f4a96",
  950: "#0e3d7e",
};

export default {
  content: ["./src/components/**/*.{js,ts,jsx,tsx,mdx}", "./src/app/**/*.{js,ts,jsx,tsx,mdx}", "./node_modules/@codyaray/ui/src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        accent,
        plum: accent, // Hub's name for its accent; see above
        canvas: "#f4f6f9", // page background behind cards
      },
      // Container-query sizes (as in Hub): name the layout change, not the width.
      containers: { pair: "36rem", cards: "42rem", split: "48rem", columns: "56rem", outline: "62rem" },
      // Stacking layers, lowest to highest (as in Hub): name the layer, never a number.
      zIndex: {
        raised: "10", float: "20", sticky: "30", dropdown: "40", rail: "45", shell: "50", "rail-open": "55", overlay: "70", "overlay-top": "80",
      },
    },
  },
  plugins: [
    typography,
    containerQueries,
    // Only devices with a mouse or trackpad: keyboard-shortcut hints (`src/components/Kbd.tsx`) never show on a phone or tablet.
    plugin(({ addVariant }) => addVariant("fine-pointer", "@media (hover: hover) and (pointer: fine)")),
  ],
} satisfies Config;
