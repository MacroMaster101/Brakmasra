import type { NextRequest } from "next/server";

type HeaderReader = Pick<Headers, "get">;
export type TrustedProxyProvider = "cloudflare" | "generic" | "none" | "vercel";

function normalizeClientAddress(value: string | null) {
  const candidate = value?.split(",")[0]?.trim();
  if (!candidate || candidate.length > 64 || !/^[\da-f:.]+$/i.test(candidate)) return null;
  return candidate.toLowerCase();
}

export function trustedProxyProvider(environment = process.env): TrustedProxyProvider {
  if (environment.VERCEL === "1") return "vercel";

  const configured = environment.TRUSTED_PROXY_PROVIDER?.trim().toLowerCase();
  if (configured === "cloudflare" || configured === "generic" || configured === "vercel") {
    return configured;
  }
  return "none";
}

export function clientAddress(
  headers: HeaderReader,
  provider: TrustedProxyProvider = trustedProxyProvider(),
) {
  // Never mix provider headers: an upstream may preserve an unrelated header
  // supplied by the client. An unknown deployment therefore fails closed to a
  // shared bucket instead of trusting attacker-controlled forwarding data.
  if (provider === "vercel") {
    return normalizeClientAddress(headers.get("x-vercel-forwarded-for"))
      || normalizeClientAddress(headers.get("x-forwarded-for"))
      || "unknown";
  }
  if (provider === "cloudflare") {
    return normalizeClientAddress(headers.get("cf-connecting-ip")) || "unknown";
  }
  if (provider === "generic") {
    return normalizeClientAddress(headers.get("x-real-ip"))
      || normalizeClientAddress(headers.get("x-forwarded-for"))
      || "unknown";
  }
  return "unknown";
}

const UNKNOWN_CLIENT_FACTOR = 20;
let warnedUnknownClient = false;

/**
 * A per-visitor limit. When the visitor's address is unknown everyone shares
 * one counter, so one busy visitor could lock out the rest: the limit is raised
 * then, and limits per account or email address do the precise work.
 */
export function clientLimit(headers: HeaderReader, limit: number) {
  if (clientAddress(headers) !== "unknown") return limit;
  if (process.env.NODE_ENV === "production" && !warnedUnknownClient) {
    warnedUnknownClient = true;
    console.error("Rate limits can't tell visitors apart. Set TRUSTED_PROXY_PROVIDER for this host.", { event: "rate_limit_unknown_client" });
  }
  return limit * UNKNOWN_CLIENT_FACTOR;
}

export function requestKey(request: NextRequest, scope: string) {
  return `${scope}:${clientAddress(request.headers)}`;
}

/** The body as text, or null when it is missing, too large, or unreadable. */
export async function readTextBody(request: Pick<Request, "body" | "headers">, maxBytes: number) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return null;
  if (!request.body) return null;

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return body;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function readJsonBody(request: Pick<Request, "body" | "headers">, maxBytes: number) {
  const body = await readTextBody(request, maxBytes);
  if (body === null) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    // NextURL normalizes loopback addresses (127.0.0.1 becomes localhost).
    // Compare with the actual HTTP Host so a valid browser request still
    // matches. Forwarded host/protocol headers are deliberately not trusted.
    const host = request.headers.get("host");
    if (host && !/^[a-z0-9.[\]:-]+$/i.test(host)) return false;
    const target = host ? new URL(`${request.nextUrl.protocol}//${host}`) : request.nextUrl;
    const supplied = new URL(origin);
    return supplied.origin === origin && supplied.origin === target.origin;
  } catch {
    return false;
  }
}
