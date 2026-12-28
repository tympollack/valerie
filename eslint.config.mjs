import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { react } from "@digitalcanopy/eslint-config/react";
import { staged } from "@digitalcanopy/eslint-config/staged";

// Ecosystem lint rollout migration (2026-12): eslint-config-next composition
// preserved, shared strict config layered in, staged burndown last so its
// severities win. Ratchet lives in the lint script (--max-warnings N);
// the filesize ratchet stays a separate script (lint:filesize).
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...react,
  staged,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-ui-audit/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Deno edge functions: Deno globals, URL imports, and the EdgeRuntime
    // global are invisible to Node-flavored eslint — this territory belongs
    // to deno lint (documented deno coverage gap in the security inventory).
    "supabase/functions/**",
  ]),
]);

export default eslintConfig;
