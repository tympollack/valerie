export const PROD_TELEMETRY_ENDPOINT = "https://hub.sunshade.icu/api/telemetry";
export const STAG_TELEMETRY_ENDPOINT = "https://hub-stag.sunshade.icu/api/telemetry";
export const VALERIE_TELEMETRY_RELAY_PATH = "/api/telemetry";
export const MAX_TELEMETRY_PATH_LENGTH = 240;
export const MAX_TELEMETRY_BATCH_EVENTS = 50;
export const MAX_TELEMETRY_EVENT_BYTES = 4096;
export const MAX_TELEMETRY_BATCH_BYTES = 32768;

const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,80}$/;
const FORBIDDEN_KEY_PATTERN =
  /(^|_)(email|user_?id|session|token|wallet|ip|cookie|password|secret)(_|$)/i;

export interface ValerieTelemetryConfig {
  endpoint: string;
  enabled: boolean;
}

export interface ValidatedTelemetryEvent {
  name: string;
  appId: "valerie";
  path: string;
  occurredAt: string;
  payload?: Record<string, unknown>;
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
 * Resolves the upstream Hub telemetry ingestion URL for server-side relaying.
 */
export function resolveUpstreamHubTelemetryEndpoint(
  hostnameOverride?: string
): string {
  const serverOverride = process.env.HUB_TELEMETRY_ENDPOINT?.trim();
  if (serverOverride) {
    return serverOverride;
  }

  const explicitEndpoint = process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT?.trim();
  if (explicitEndpoint) {
    return explicitEndpoint;
  }

  const configuredHub = process.env.NEXT_PUBLIC_HUB_API_URL?.trim();
  if (configuredHub) {
    return `${configuredHub.replace(/\/+$/, "")}/api/telemetry`;
  }

  const rawHost =
    hostnameOverride ??
    (typeof window !== "undefined" ? (window.location?.hostname ?? "") : "");
  const host = rawHost.trim().toLowerCase().split(":")[0];

  if (
    host === "valerie.sunshade.icu" ||
    host === "votary.app" ||
    host === "www.votary.app"
  ) {
    return PROD_TELEMETRY_ENDPOINT;
  }

  const envHint = (
    process.env.NEXT_PUBLIC_ENVIRONMENT ||
    process.env.NEXT_PUBLIC_VERCEL_ENV ||
    process.env.VERCEL_ENV ||
    ""
  )
    .trim()
    .toLowerCase();

  const isStaging =
    !host ||
    isLocalTelemetryHost(host) ||
    host.includes("-stag") ||
    host.includes("staging") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".pages.dev") ||
    envHint === "staging" ||
    envHint === "preview";

  return isStaging ? STAG_TELEMETRY_ENDPOINT : PROD_TELEMETRY_ENDPOINT;
}

/**
 * Resolves the browser telemetry endpoint and whether cookieless analytics is
 * enabled for the current hostname. Uses the same-origin `/api/telemetry`
 * relay on deployed domains so canonical redirects (e.g. `www.votary.app`)
 * avoid cross-origin CORS preflight failures.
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
      endpoint: VALERIE_TELEMETRY_RELAY_PATH,
      enabled: false,
    };
  }

  return {
    endpoint: VALERIE_TELEMETRY_RELAY_PATH,
    enabled: true,
  };
}

function hasForbiddenTelemetryKey(value: unknown, depth = 0): boolean {
  if (depth > 4 || value == null) return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenTelemetryKey(item, depth + 1));
  }
  if (typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, nested]) => {
      const normalizedKey = key
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase();
      return (
        FORBIDDEN_KEY_PATTERN.test(normalizedKey) ||
        hasForbiddenTelemetryKey(nested, depth + 1)
      );
    }
  );
}

function utf8ByteLength(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function isValidValerieEvent(
  event: unknown
): event is ValidatedTelemetryEvent {
  if (!event || typeof event !== "object" || Array.isArray(event)) return false;
  const row = event as Record<string, unknown>;
  if (
    typeof row.name !== "string" ||
    !EVENT_NAME_PATTERN.test(row.name) ||
    row.appId !== "valerie" ||
    typeof row.path !== "string" ||
    row.path.length === 0 ||
    row.path.length > MAX_TELEMETRY_PATH_LENGTH ||
    row.path.includes("?") ||
    row.path.includes("#") ||
    typeof row.occurredAt !== "string" ||
    Number.isNaN(Date.parse(row.occurredAt))
  ) {
    return false;
  }

  if (row.payload !== undefined) {
    if (
      row.payload === null ||
      typeof row.payload !== "object" ||
      Array.isArray(row.payload) ||
      hasForbiddenTelemetryKey(row.payload)
    ) {
      return false;
    }
  }

  return utf8ByteLength(row) <= MAX_TELEMETRY_EVENT_BYTES;
}

/**
 * Validates and strips a telemetry batch down to explicit cookieless fields.
 */
export function parseValerieTelemetryBatch(
  body: unknown
): ValidatedTelemetryEvent[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.events)) return null;
  if (
    record.events.length === 0 ||
    record.events.length > MAX_TELEMETRY_BATCH_EVENTS
  ) {
    return null;
  }
  if (!record.events.every(isValidValerieEvent)) return null;

  const sanitized: ValidatedTelemetryEvent[] = record.events.map((event) => ({
    name: event.name,
    appId: "valerie",
    path: sanitizeValerieTelemetryPath(event.path),
    occurredAt: event.occurredAt,
    ...(event.payload !== undefined ? { payload: event.payload } : {}),
  }));

  if (utf8ByteLength(sanitized) > MAX_TELEMETRY_BATCH_BYTES) return null;
  return sanitized;
}
