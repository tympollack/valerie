import type { NextConfig } from "next";
import {
  buildSecurityHeaders,
  createSunshadeCspDirectives,
  mergeCspDirectives,
} from "@digitalcanopy/security";

const cspDirectives = createSunshadeCspDirectives({
  environment: "production",
  additionalConnectSrc: ["https://*.sunshade.icu", "wss://*.sunshade.icu"],
});

const embedCspDirectives = mergeCspDirectives(cspDirectives, {
  "frame-ancestors": false,
});
embedCspDirectives["frame-ancestors"] = ["https:"];

const standardHeaders = buildSecurityHeaders({
  environment: "production",
  csp: cspDirectives,
  // Keep Report-Only until per-request nonce middleware authorizes Next.js inline bootstrap scripts (TASK-SEC-CSP-ROLLOUT).
  cspReportOnly: true,
  hsts: true,
});

const embedHeaders = buildSecurityHeaders({
  environment: "production",
  frameOptions: false,
  csp: embedCspDirectives,
  cspReportOnly: true,
  hsts: true,
});

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingIncludes: {
    "/api/health": ["./package.json", "./package-lock.json"],
  },
  transpilePackages: ["@digitalcanopy/supabase", "@digitalcanopy/ui"],
  async headers() {
    return [
      {
        source: "/((?!decree/).*)",
        headers: standardHeaders,
      },
      {
        source: "/decree/:path*",
        missing: [
          { type: "query", key: "embed", value: "badge" },
          { type: "query", key: "embed", value: "1" },
        ],
        headers: standardHeaders,
      },
      {
        source: "/decree/:path*",
        has: [{ type: "query", key: "embed", value: "(?:badge|1)" }],
        headers: embedHeaders,
      },
    ];
  },
  turbopack: {
    resolveAlias: {
      "react-native": "react-native-web",
    },
  },
};

export default nextConfig;
