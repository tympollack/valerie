import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/telemetry/route";

describe("POST /api/telemetry relay", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
  });

  it("relays valid batches from www.votary.app to production Hub without forwarding cookies or auth", async () => {
    delete process.env.HUB_TELEMETRY_ENDPOINT;
    delete process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
    delete process.env.NEXT_PUBLIC_HUB_API_URL;

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 202 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest("https://www.votary.app/api/telemetry", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "www.votary.app",
        cookie: "sunshade_sso=sensitive-cookie",
        authorization: "Bearer secret-jwt",
        "x-forwarded-for": "203.0.113.10",
      },
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "valerie",
            path: "/decree/decree-1",
            occurredAt: "2026-12-16T19:00:00.000Z",
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, accepted: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [upstreamUrl, init] = fetchMock.mock.calls[0];
    expect(upstreamUrl).toBe("https://hub.sunshade.icu/api/telemetry");
    expect((init as RequestInit).headers).toEqual({
      "Content-Type": "application/json",
    });
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      events: [
        {
          name: "pageview",
          appId: "valerie",
          path: "/decree/decree-1",
          occurredAt: "2026-12-16T19:00:00.000Z",
        },
      ],
    });
  });

  it("relays valid batches from valerie-stag.sunshade.icu to staging Hub", async () => {
    delete process.env.HUB_TELEMETRY_ENDPOINT;
    delete process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
    delete process.env.NEXT_PUBLIC_HUB_API_URL;

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 202 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest("https://valerie-stag.sunshade.icu/api/telemetry", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-host": "valerie-stag.sunshade.icu",
      },
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "valerie",
            path: "/settings",
            occurredAt: "2026-12-16T19:00:00.000Z",
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(202);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://hub-stag.sunshade.icu/api/telemetry"
    );
  });

  it("rejects batches with non-valerie appId, query params, or forbidden PII keys", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const badAppId = new NextRequest("https://www.votary.app/api/telemetry", {
      method: "POST",
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "other-app",
            path: "/",
            occurredAt: "2026-12-16T19:00:00.000Z",
          },
        ],
      }),
    });
    expect((await POST(badAppId)).status).toBe(400);

    const badQuery = new NextRequest("https://www.votary.app/api/telemetry", {
      method: "POST",
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "valerie",
            path: "/poll/1?token=secret",
            occurredAt: "2026-12-16T19:00:00.000Z",
          },
        ],
      }),
    });
    expect((await POST(badQuery)).status).toBe(400);

    const badPayload = new NextRequest("https://www.votary.app/api/telemetry", {
      method: "POST",
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "valerie",
            path: "/",
            occurredAt: "2026-12-16T19:00:00.000Z",
            payload: { userId: "user-123" },
          },
        ],
      }),
    });
    expect((await POST(badPayload)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails gracefully with 503 when upstream Hub is unreachable", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connect ETIMEDOUT"));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest("https://www.votary.app/api/telemetry", {
      method: "POST",
      headers: { host: "www.votary.app" },
      body: JSON.stringify({
        events: [
          {
            name: "pageview",
            appId: "valerie",
            path: "/",
            occurredAt: "2026-12-16T19:00:00.000Z",
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
  });
});
