import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Provide minimal Next.js stubs so importing action modules mirrors server-action loading
// without requiring a live Next.js request context.
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ getAll: () => [], get: () => undefined })),
  headers: vi.fn(async () => ({ get: () => null })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  unstable_cache: vi.fn((fn: (...args: any[]) => any) => fn),
}));

const ROOT_DIR = process.cwd();
const SCAN_DIRS = ["app", "components", "hooks", "lib"];

function collectTsFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["node_modules", ".next", "coverage", "dist"].includes(entry.name)) {
        collectTsFiles(fullPath, acc);
      }
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function hasUseServerDirective(source: string): boolean {
  const stripped = source.replace(/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*/g, "");
  return /^(['"])use server\1\s*;?/.test(stripped);
}

describe('"use server" module export validation', () => {
  const allFiles = SCAN_DIRS.flatMap((d) => collectTsFiles(path.join(ROOT_DIR, d)));
  const useServerModules = allFiles
    .filter((filePath) => hasUseServerDirective(fs.readFileSync(filePath, "utf-8")))
    .map((filePath) => ({
      filePath,
      relPath: path.relative(ROOT_DIR, filePath).replace(/\\/g, "/"),
    }))
    .sort((a, b) => a.relPath.localeCompare(b.relPath));

  it("discovers 'use server' modules in the repository", () => {
    expect(useServerModules.length).toBeGreaterThan(0);
    expect(useServerModules.map((m) => m.relPath)).toContain("app/actions/vote.ts");
  });

  it("ensures 'use server' files do not contain forbidden exports (re-exports, constants, sync functions)", () => {
    const violations: string[] = [];

    for (const { filePath, relPath } of useServerModules) {
      const lines = fs.readFileSync(filePath, "utf-8").split(/\r?\n/);

      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("export ")) return;

        // Allowed: type/interface declarations and async function declarations
        if (
          /^export\s+(interface|type)\s+[A-Za-z0-9_]+/.test(trimmed) ||
          /^export\s+async\s+function\s+[A-Za-z0-9_]+/.test(trimmed)
        ) {
          return;
        }

        violations.push(`${relPath}:${idx + 1}: ${trimmed}`);
      });
    }

    expect(violations).toEqual([]);
  });

  it("loads every 'use server' action module cleanly and confirms all runtime exports are async functions", async () => {
    const modules = await Promise.all(
      useServerModules.map(async ({ filePath, relPath }) => ({
        relPath,
        mod: (await import(/* @vite-ignore */ filePath)) as Record<string, unknown>,
      }))
    );

    expect(modules).toHaveLength(useServerModules.length);

    for (const { relPath, mod } of modules) {
      const entries = Object.entries(mod);
      expect(entries.length, `${relPath} should export at least one action`).toBeGreaterThan(0);

      for (const [exportName, val] of entries) {
        expect(typeof val, `${relPath}:${exportName} should be a function`).toBe("function");
        expect(
          (val as { constructor?: { name?: string } }).constructor?.name,
          `${relPath}:${exportName} should be an AsyncFunction`
        ).toBe("AsyncFunction");
      }
    }
  });

  it("loads app/actions/vote.ts without supabase mocks and executes unauthenticated guard cleanly", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "example-anon-key";

    try {
      const { submitVote, castVote } = await import("@/app/actions/vote");
      const res1 = await submitVote({
        pollId: "322c09d3-0434-42c5-89b4-65c672fd622b",
        likertScore: 2,
        confidenceScore: 75,
      });
      const res2 = await castVote({
        pollId: "322c09d3-0434-42c5-89b4-65c672fd622b",
        likertScore: 2,
        confidenceScore: 75,
      });

      expect(res1.success).toBe(false);
      expect(res1.error).toContain("signed in");
      expect(res2.success).toBe(false);
      expect(res2.error).toContain("signed in");
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });
});
