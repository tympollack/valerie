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

type BoundedBodyResult =
  | { ok: true; text: string }
  | { ok: false; status: number; error: string };

async function readBoundedUtf8Body(
  request: NextRequest,
  maxBytes: number
): Promise<BoundedBodyResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: "Telemetry batch exceeds allowed payload size",
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      error: "Telemetry batch is empty",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: "Telemetry batch exceeds allowed payload size",
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Unable to read telemetry request body",
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Lock may already be released after cancel/completion
    }
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      error: "Telemetry batch is empty",
    };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(combined);
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Invalid UTF-8 telemetry payload",
    };
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  const bodyResult = await readBoundedUtf8Body(
    request,
    MAX_RAW_RELAY_BODY_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(bodyResult.text);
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
