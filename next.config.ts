import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["pg"],
  // The shared UI package ships TypeScript source.
  transpilePackages: ["@codyaray/ui"],
  // Dev server is opened at 127.0.0.1; without this Next blocks its dev scripts and nothing hydrates.
  allowedDevOrigins: ["127.0.0.1"],
};

export default config;
