import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

import {
  ValerieTelemetryProvider,
  isLocalTelemetryHost,
  resolveUpstreamHubTelemetryEndpoint,
  resolveValerieTelemetryConfig,
  sanitizeValerieTelemetryPath,
} from "@/components/telemetry/ValerieTelemetryProvider";

describe("ValerieTelemetryProvider", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const originalLocation = window.location;

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    mockPathname = "/";
  });

  it("sanitizes query tokens, hash fragments, and oversized paths", () => {
    expect(sanitizeValerieTelemetryPath(null)).toBe("/");
    expect(
      sanitizeValerieTelemetryPath("/auth/callback?code=secret#access_token=abc")
    ).toBe("/auth/callback");
    expect(sanitizeValerieTelemetryPath("/poll/123?token=hmac-secret")).toBe(
      "/poll/123"
    );
    expect(sanitizeValerieTelemetryPath("///decree//abc//")).toBe(
      "/decree/abc/"
    );

    const longPath = `/${"a".repeat(300)}`;
    expect(sanitizeValerieTelemetryPath(longPath)).toHaveLength(240);
  });

  it("recognizes loopback and private LAN hostnames as local", () => {
    expect(isLocalTelemetryHost("")).toBe(true);
    expect(isLocalTelemetryHost("localhost")).toBe(true);
    expect(isLocalTelemetryHost("127.0.0.1")).toBe(true);
    expect(isLocalTelemetryHost("192.168.1.42")).toBe(true);
    expect(isLocalTelemetryHost("10.0.0.15")).toBe(true);
    expect(isLocalTelemetryHost("172.16.0.10")).toBe(true);
    expect(isLocalTelemetryHost("valerie.sunshade.icu")).toBe(false);
    expect(isLocalTelemetryHost("www.votary.app")).toBe(false);
    expect(isLocalTelemetryHost("valerie-stag.sunshade.icu")).toBe(false);
  });

  it("resolves same-origin relay config and upstream Hub endpoints", () => {
    delete process.env.HUB_TELEMETRY_ENDPOINT;
    delete process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
    delete process.env.NEXT_PUBLIC_HUB_API_URL;
    delete process.env.NEXT_PUBLIC_ENVIRONMENT;
    delete process.env.NEXT_PUBLIC_VERCEL_ENV;
    delete process.env.VERCEL_ENV;

    expect(resolveValerieTelemetryConfig("valerie.sunshade.icu")).toEqual({
      endpoint: "/api/telemetry",
      enabled: true,
    });
    expect(resolveValerieTelemetryConfig("www.votary.app")).toEqual({
      endpoint: "/api/telemetry",
      enabled: true,
    });
    expect(resolveValerieTelemetryConfig("valerie-stag.sunshade.icu")).toEqual({
      endpoint: "/api/telemetry",
      enabled: true,
    });
    expect(resolveValerieTelemetryConfig("valerie-preview.vercel.app")).toEqual({
      endpoint: "/api/telemetry",
      enabled: true,
    });
    expect(resolveValerieTelemetryConfig("192.168.1.20")).toEqual({
      endpoint: "/api/telemetry",
      enabled: false,
    });

    expect(resolveUpstreamHubTelemetryEndpoint("valerie.sunshade.icu")).toBe(
      "https://hub.sunshade.icu/api/telemetry"
    );
    expect(resolveUpstreamHubTelemetryEndpoint("www.votary.app")).toBe(
      "https://hub.sunshade.icu/api/telemetry"
    );
    expect(resolveUpstreamHubTelemetryEndpoint("valerie-stag.sunshade.icu")).toBe(
      "https://hub-stag.sunshade.icu/api/telemetry"
    );
    expect(resolveUpstreamHubTelemetryEndpoint("valerie-preview.vercel.app")).toBe(
      "https://hub-stag.sunshade.icu/api/telemetry"
    );

    process.env.NEXT_PUBLIC_HUB_API_URL = "https://hub-stag.sunshade.icu/";
    expect(resolveValerieTelemetryConfig("localhost")).toEqual({
      endpoint: "https://hub-stag.sunshade.icu/api/telemetry",
      enabled: true,
    });

    process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT =
      "https://custom.sunshade.icu/ingest";
    expect(resolveValerieTelemetryConfig("localhost")).toEqual({
      endpoint: "https://custom.sunshade.icu/ingest",
      enabled: true,
    });
  });

  it("posts cookieless pageview batches to same-origin /api/telemetry on www.votary.app", async () => {
    delete process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
    delete process.env.NEXT_PUBLIC_HUB_API_URL;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { hostname: "www.votary.app" },
    });
    mockPathname = "/poll/poll-42?token=secret-action-token";

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    global.fetch = fetchMock as unknown as typeof fetch;

    const view = render(
      <ValerieTelemetryProvider>
        <div>Valerie Shell</div>
      </ValerieTelemetryProvider>
    );

    expect(screen.getByText("Valerie Shell")).toBeInTheDocument();

    mockPathname = "/my-ballots";
    view.rerender(
      <ValerieTelemetryProvider>
        <div>Valerie Shell</div>
      </ValerieTelemetryProvider>
    );

    view.unmount();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/telemetry");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.events[0]).toMatchObject({
      name: "pageview",
      appId: "valerie",
      path: "/poll/poll-42",
    });
    expect(body.events[1]).toMatchObject({
      name: "pageview",
      appId: "valerie",
      path: "/my-ballots",
    });
  });

  it("disables telemetry requests on localhost when no override is configured", () => {
    delete process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;
    delete process.env.NEXT_PUBLIC_HUB_API_URL;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { hostname: "localhost" },
    });
    mockPathname = "/settings";

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    global.fetch = fetchMock as unknown as typeof fetch;

    const view = render(
      <ValerieTelemetryProvider>
        <div>Local Valerie</div>
      </ValerieTelemetryProvider>
    );

    expect(screen.getByText("Local Valerie")).toBeInTheDocument();
    view.unmount();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
