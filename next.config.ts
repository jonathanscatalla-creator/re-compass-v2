import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function createNextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    output: "standalone",
    reactStrictMode: true,
    serverExternalPackages: ["unpdf", "@libsql/client", "nodemailer"],
    ...(isDev
      ? {
          distDir: "build/next-dev",
          experimental: {
            devtoolSegmentExplorer: false,
          },
        }
      : {}),
  };
}
