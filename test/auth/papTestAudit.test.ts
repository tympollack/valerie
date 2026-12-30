import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FORBIDDEN_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: "anti-sybil", regex: /\banti[-\s]?sybil\b/i },
  { label: "sybil", regex: /\bsybil\b/i },
  { label: "TIER: UNVERIFIED", regex: /\btier\s*:\s*unverified\b/i },
  { label: "Single-human proof", regex: /\bsingle-human\s+proof\b/i },
];

function collectTsxFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTsxFiles(fullPath, out);
    } else if (entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx")) {
      out.push(fullPath);
    }
  }
  return out;
}

/**
 * Strips JS/TS comments and checks JSX text nodes plus string literals
 * passed to visible UI props (aria-label, title, placeholder, label, description).
 */
function extractUserFacingCopy(source: string): string[] {
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

  const segments: string[] = [];

  // JSX text between tags (>text<)
  for (const match of withoutComments.matchAll(/>([^<>{}]+)</g)) {
    const text = match[1].trim();
    if (text) segments.push(text);
  }

  // Quoted strings inside JSX visible attributes
  const attrRegex = /\b(?:aria-label|title|placeholder|alt|label|description)\s*=\s*"([^"]+)"/g;
  for (const match of withoutComments.matchAll(attrRegex)) {
    if (match[1].trim()) segments.push(match[1].trim());
  }

  return segments;
}

describe("Pap Test UI Copy Audit (TASK-VAL-VERIFY-COPY-PAP-TEST)", () => {
  it("contains zero cryptographic or anti-Sybil jargon in voter-facing TSX copy", () => {
    const repoRoot = process.cwd();
    const files = [
      ...collectTsxFiles(path.join(repoRoot, "components")),
      ...collectTsxFiles(path.join(repoRoot, "app")),
    ];

    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const filePath of files) {
      const relativePath = path.relative(repoRoot, filePath).replace(/\\/g, "/");
      const content = fs.readFileSync(filePath, "utf8");
      const copySegments = extractUserFacingCopy(content);

      for (const segment of copySegments) {
        for (const { label, regex } of FORBIDDEN_PATTERNS) {
          if (regex.test(segment)) {
            violations.push(`${relativePath}: matched "${label}" in "${segment}"`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
