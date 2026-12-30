import { describe, it, expect, vi, afterEach } from "vitest";
import { latLngToCell } from "h3-js";
import {
  K_ANONYMITY_MIN_PARTICIPANTS,
  filterKAnonymousBuckets,
  resolveVoterLocale,
} from "@/lib/geo/resolveVoterLocale";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

describe("lib/geo/resolveVoterLocale privacy & K-anonymity (TASK-VAL-UNIT-TEST-SUITE)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("converts raw lat/lng headers into h3_res7 + ISO codes with zero coordinate leakage in outputs or logs", async () => {
    const lat = 39.961234;
    const lng = -82.998876;
    const expectedH3 = latLngToCell(lat, lng, 7);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await resolveVoterLocale({
      "x-country-iso": "us",
      "x-admin1-code": "US-OH",
      "x-admin2-code": "Franklin County",
      "x-vercel-ip-latitude": String(lat),
      "x-vercel-ip-longitude": String(lng),
    });

    expect(result).toEqual({
      country_iso: "US",
      admin1_code: "US-OH",
      admin2_code: "Franklin County",
      h3_res7: expectedH3,
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(String(lat));
    expect(serialized).not.toContain(String(lng));
    expect(serialized).not.toMatch(/"(lat|lng|latitude|longitude)"/i);

    const allLogs = [
      ...logSpy.mock.calls,
      ...warnSpy.mock.calls,
      ...errorSpy.mock.calls,
    ].flat().join(" ");
    expect(allLogs).not.toContain(String(lat));
    expect(allLogs).not.toContain(String(lng));
  });

  it("converts profile metadata lat/lng strictly to H3 res-7 and discards raw coordinates", async () => {
    const lat = 43.6532;
    const lng = -79.3832;
    const expectedH3 = latLngToCell(lat, lng, 7);

    const result = await resolveVoterLocale(
      {},
      {
        id: "voter-1",
        user_metadata: {
          country: "ca",
          state: "ON",
          county: "Toronto",
          latitude: lat,
          longitude: lng,
        },
      }
    );

    expect(result).toEqual({
      country_iso: "CA",
      admin1_code: "ON",
      admin2_code: "Toronto",
      h3_res7: expectedH3,
    });
    expect(JSON.stringify(result)).not.toContain(String(lat));
    expect(JSON.stringify(result)).not.toContain(String(lng));
  });

  it("omits buckets with count < 10 and keeps buckets with count >= 10", () => {
    expect(K_ANONYMITY_MIN_PARTICIPANTS).toBe(10);

    const buckets = [
      { locale_bucket: "sparse-1", participant_count: 1 },
      { locale_bucket: "boundary-low", participant_count: 9 },
      { locale_bucket: "boundary-pass", participant_count: 10 },
      { locale_bucket: "dense-1", participant_count: 45 },
      { locale_bucket: "count-alias-low", count: 5 },
      { locale_bucket: "count-alias-pass", count: 12 },
    ];

    const filtered = filterKAnonymousBuckets(buckets);
    expect(filtered.map((b) => b.locale_bucket)).toEqual([
      "boundary-pass",
      "dense-1",
      "count-alias-pass",
    ]);
  });
});
