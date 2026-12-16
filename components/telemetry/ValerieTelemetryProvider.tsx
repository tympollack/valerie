"use client";

import React, { useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { AnalyticsProvider, useAnalytics } from "@digitalcanopy/analytics/react";

const PROD_TELEMETRY_ENDPOINT = "https://hub.sunshade.icu/api/telemetry";
const STAG_TELEMETRY_ENDPOINT = "https://hub-stag.sunshade.icu/api/telemetry";
const MAX_TELEMETRY_PATH_LENGTH = 240;

export interface ValerieTelemetryConfig {
  endpoint: string;
  enabled: boolean;
}

/**
 * Strips query parameters, hash fragments, and unsafe path formatting so
 * email action tokens or OAuth callback parameters never enter telemetry.
 */
export function sanitizeValerieTelemetryPath(
  pathname: string | null | undefined
): string {
  const withoutQueryOrHash = (pathname || "/").split(/[?#]/, 1)[0].trim();
  const collapsed = withoutQueryOrHash.replace(/\/{2,}/g, "/");
  const normalized = !collapsed
    ? "/"
    : collapsed.startsWith("/")
      ? collapsed
      : `/${collapsed}`;
  return normalized.slice(0, MAX_TELEMETRY_PATH_LENGTH) || "/";
}

/**
 * Returns true for loopback, empty SSR host, `.local`, and RFC1918/link-local LAN hosts.
 */
export function isLocalTelemetryHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().split(":")[0];
  if (!host) return true;

  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local")
  ) {
    return true;
  }

  return (
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

/**
 * Resolves the Hub telemetry ingestion endpoint and whether cookieless
 * analytics should emit events for the active deployment environment.
 */
export function resolveValerieTelemetryConfig(
  hostnameOverride?: string
): ValerieTelemetryConfig {
  const explicitEndpoint = process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT?.trim();
  if (explicitEndpoint) {
    return { endpoint: explicitEndpoint, enabled: true };
  }

  const configuredHub = process.env.NEXT_PUBLIC_HUB_API_URL?.trim();
  if (configuredHub) {
    return {
      endpoint: `${configuredHub.replace(/\/+$/, "")}/api/telemetry`,
      enabled: true,
    };
  }

  const rawHost =
    hostnameOverride ??
    (typeof window !== "undefined" ? (window.location?.hostname ?? "") : "");
  const host = rawHost.trim().toLowerCase().split(":")[0];

  if (isLocalTelemetryHost(host)) {
    return {
      endpoint: STAG_TELEMETRY_ENDPOINT,
      enabled: false,
    };
  }

  if (
    host === "valerie.sunshade.icu" ||
    host === "votary.app" ||
    host === "www.votary.app"
  ) {
    return {
      endpoint: PROD_TELEMETRY_ENDPOINT,
      enabled: true,
    };
  }

  const envHint = (
    process.env.NEXT_PUBLIC_ENVIRONMENT ||
    process.env.NEXT_PUBLIC_VERCEL_ENV ||
    ""
  )
    .trim()
    .toLowerCase();

  const isStaging =
    host.includes("-stag") ||
    host.includes("staging") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".pages.dev") ||
    envHint === "staging" ||
    envHint === "preview";

  return {
    endpoint: isStaging ? STAG_TELEMETRY_ENDPOINT : PROD_TELEMETRY_ENDPOINT,
    enabled: true,
  };
}

function ValerieRoutePageviewTracker() {
  const pathname = usePathname() || "/";
  const analytics = useAnalytics();

  useEffect(() => {
    analytics.pageview(sanitizeValerieTelemetryPath(pathname));
  }, [analytics, pathname]);

  return null;
}

const SSR_FALLBACK_CONFIG: ValerieTelemetryConfig = {
  endpoint: STAG_TELEMETRY_ENDPOINT,
  enabled: false,
};

function subscribeNoop(): () => void {
  return () => {};
}

/**
 * Wraps the Valerie app shell with cookieless `@digitalcanopy/analytics`
 * pageview telemetry routed to Hub `/api/telemetry`.
 */
export function ValerieTelemetryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const config = useMemo(
    () => (isClient ? resolveValerieTelemetryConfig() : SSR_FALLBACK_CONFIG),
    [isClient]
  );

  return (
    <AnalyticsProvider
      appId="valerie"
      endpoint={config.endpoint}
      enabled={config.enabled}
      batchSize={5}
      flushIntervalMs={2500}
    >
      <ValerieRoutePageviewTracker />
      {children}
    </AnalyticsProvider>
  );
}
