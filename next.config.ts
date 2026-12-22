import type { NextConfig } from "next";
import { createNextSecurityHeaders } from "@digitalcanopy/security/next";
import { createSunshadeCspDirectives } from "@digitalcanopy/security";

const cspDirectives = createSunshadeCspDirectives({
  environment: "production",
  additionalConnectSrc: ["https://*.sunshade.icu", "wss://*.sunshade.icu"],
});

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingIncludes: {
    "/api/health": ["./package.json", "./package-lock.json"],
  },
  transpilePackages: ["@digitalcanopy/supabase", "@digitalcanopy/ui"],
  async headers() {
    return createNextSecurityHeaders({
      environment: "production",
      csp: cspDirectives,
      cspReportOnly: process.env.SECURITY_CSP_REPORT_ONLY !== "false",
      hsts: true,
    });
  },
  turbopack: {
    resolveAlias: {
      "react-native": "react-native-web",
    },
  },
};

export default nextConfig;
