"use client";

import React, { useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { AnalyticsProvider, useAnalytics } from "@digitalcanopy/analytics/react";
import {
  VALERIE_TELEMETRY_RELAY_PATH,
  resolveValerieTelemetryConfig,
  sanitizeValerieTelemetryPath,
  type ValerieTelemetryConfig,
} from "@/lib/telemetry/config";

export {
  isLocalTelemetryHost,
  resolveUpstreamHubTelemetryEndpoint,
  resolveValerieTelemetryConfig,
  sanitizeValerieTelemetryPath,
  type ValerieTelemetryConfig,
} from "@/lib/telemetry/config";

const SSR_FALLBACK_CONFIG: ValerieTelemetryConfig = {
  endpoint: VALERIE_TELEMETRY_RELAY_PATH,
  enabled: false,
};

function subscribeNoop(): () => void {
  return () => {};
}

function ValerieRoutePageviewTracker() {
  const pathname = usePathname() || "/";
  const analytics = useAnalytics();

  useEffect(() => {
    analytics.pageview(sanitizeValerieTelemetryPath(pathname));
  }, [analytics, pathname]);

  return null;
}

/**
 * Wraps the Valerie app shell with cookieless `@digitalcanopy/analytics`
 * pageview telemetry routed via Valerie's same-origin `/api/telemetry` relay.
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
