import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("valerie security headers", () => {
  it("protects standard routes and non-embed decree pages with X-Frame-Options SAMEORIGIN and Report-Only CSP", async () => {
    const entries = await nextConfig.headers!();
    const regular = entries.find((e) => e.source === "/((?!decree/).*)");
    const decreeRegular = entries.find((e) => e.source === "/decree/:path*" && e.missing);

    for (const entry of [regular, decreeRegular]) {
      expect(entry).toBeDefined();
      const map = new Map(entry!.headers.map((h) => [h.key, h.value]));
      expect(map.get("X-Frame-Options")).toBe("SAMEORIGIN");
      expect(map.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains; preload");
      expect(map.get("Content-Security-Policy-Report-Only")).toContain("frame-ancestors 'self'");
      expect(map.has("Content-Security-Policy")).toBe(false);
    }
  });

  it("omits X-Frame-Options and allows https: frame-ancestors for decree badge embeds", async () => {
    const entries = await nextConfig.headers!();
    const embedEntry = entries.find((e) => e.source === "/decree/:path*" && e.has);
    expect(embedEntry).toBeDefined();

    const map = new Map(embedEntry!.headers.map((h) => [h.key, h.value]));
    expect(map.has("X-Frame-Options")).toBe(false);
    expect(map.get("Content-Security-Policy-Report-Only")).toContain("frame-ancestors https:");
    expect(map.has("Content-Security-Policy")).toBe(false);
  });
});
