import { NextResponse, type NextRequest } from "next/server";
import {
  MAX_TELEMETRY_BATCH_BYTES,
  parseValerieTelemetryBatch,
  resolveUpstreamHubTelemetryEndpoint,
} from "@/lib/telemetry/config";

export const dynamic = "force-dynamic";

const MAX_RAW_RELAY_BODY_BYTES = MAX_TELEMETRY_BATCH_BYTES + 4096;
const UPSTREAM_TIMEOUT_MS = 5000;

function extractRequestHostname(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    return forwardedHost.split(":")[0];
  }

  const hostHeader = request.headers.get("host")?.split(",")[0]?.trim();
  if (hostHeader) {
    return hostHeader.split(":")[0];
  }

  try {
    return new URL(request.url).hostname;
  } catch {
    return "";
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read telemetry request body" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (
    !rawBody ||
    new TextEncoder().encode(rawBody).byteLength > MAX_RAW_RELAY_BODY_BYTES
  ) {
    return NextResponse.json(
      { error: "Telemetry batch exceeds allowed payload size" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid telemetry JSON payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const events = parseValerieTelemetryBatch(parsedJson);
  if (!events) {
    return NextResponse.json(
      { error: "Invalid telemetry event batch" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const upstreamEndpoint = resolveUpstreamHubTelemetryEndpoint(
    extractRequestHostname(request)
  );

  try {
    const upstreamResponse = await fetch(upstreamEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ events }),
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstreamResponse.ok) {
      const status =
        upstreamResponse.status >= 400 && upstreamResponse.status < 500
          ? 400
          : 502;
      return NextResponse.json(
        { error: "Telemetry ingestion rejected batch" },
        { status, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: true, accepted: events.length },
      { status: 202, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Telemetry ingestion service unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
