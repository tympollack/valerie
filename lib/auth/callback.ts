/**
 * Project Valerie: Cross-Domain Hub Authentication Callback Utilities
 * File: lib/auth/callback.ts
 *
 * Implements token parsing from URL hash fragments and query strings,
 * Anti-Sybil human verification validation, and cross-domain cookie hydration
 * for votary.app.
 */

import {
  decodeJWT,
  extractAntiSybilProof,
  getCrossDomainCookieOptions,
  type SSOTokenPayload,
  type VerificationTier,
  type TrustState,
} from "@/lib/auth/ssoHandshake"

export interface ParsedCallbackTokens {
  accessToken: string | null
  refreshToken: string | null
  code: string | null
  returnTo: string
  error: string | null
  errorDescription: string | null
}

export interface AntiSybilVerification {
  isHumanVerified: boolean
  verificationTier: VerificationTier
  trustState: TrustState
  userId: string | null
}

export interface ProcessCallbackParams {
  hash: string
  search: string
  hostname: string
  exchangeCode?: (code: string) => Promise<{ access_token: string; refresh_token?: string } | null>
  setSession?: (session: { access_token: string; refresh_token?: string }) => Promise<{ access_token?: string; refresh_token?: string } | void | null>
  persistServerSession: (
    accessToken: string,
    refreshToken?: string | null
  ) => Promise<
    | {
        success: boolean
        error?: string
        accessToken?: string
        refreshToken?: string | null
      }
    | void
  >
}

export interface ProcessCallbackResult {
  success: boolean
  destination?: string
  error?: string
}

/**
 * Safely strips sensitive credential parameters from URL hash fragments
 * (e.g. #access_token=... or #refresh_token=...) while preserving UI anchor fragments.
 */
export function stripCredentialHash(hash: string): string {
  if (!hash) return ""
  if (
    hash.includes("access_token=") ||
    hash.includes("refresh_token=") ||
    hash.includes("token_type=") ||
    hash.includes("provider_token=")
  ) {
    return ""
  }
  return hash
}

/**
 * Safely sanitizes the return_to target URL to prevent open redirect vulnerabilities.
 * Enforces local relative paths starting with / (excluding protocol-relative //)
 * or safe absolute URLs strictly matching the current callback host's cookie apex domain.
 * Strips sensitive auth token hash fragments (#access_token=...) to avoid token leakage.
 */
export function sanitizeReturnTo(
  target: string | null | undefined,
  currentHostname: string = "votary.app"
): string {
  if (!target || typeof target !== "string") {
    return "/deliberation"
  }

  // Reject immediately if target contains backslashes or protocol-relative slashes
  if (target.includes("\\") || target.trim().startsWith("//")) {
    return "/deliberation"
  }

  // Strip control characters and whitespace
  // eslint-disable-next-line no-control-regex -- control chars are exactly what this redirect sanitizer strips
  const cleaned = target.replace(/[\x00-\x1F\x7F\s]+/g, "").trim()
  if (cleaned.includes("\\") || cleaned.startsWith("//")) {
    return "/deliberation"
  }

  // 1. If target is a clean local relative path (starts with / and does not specify a protocol),
  // it is valid on any current host (including Vercel preview deployments, localhost, and production).
  if (
    cleaned.startsWith("/") &&
    !cleaned.startsWith("//") &&
    !cleaned.includes("://") &&
    !cleaned.includes("\\")
  ) {
    try {
      const parsedLocal = new URL(cleaned, "https://local.check")
      if (parsedLocal.origin === "https://local.check") {
        const safeHash = stripCredentialHash(parsedLocal.hash)
        const safePath = parsedLocal.pathname + parsedLocal.search + safeHash
        if (safePath.startsWith("/") && !safePath.startsWith("//") && !safePath.includes("\\")) {
          return safePath
        }
      }
    } catch {
      return "/deliberation"
    }
  }

  // 2. For absolute URLs, enforce that the destination host shares the same recognized
  // cookie apex domain (votary.app or sunshade.icu) as currentHostname to prevent cross-apex session loss.
  const baseOrigin = currentHostname.includes("://")
    ? currentHostname
    : `https://${currentHostname}`

  try {
    const baseHost = new URL(baseOrigin).hostname.toLowerCase()
    const isBaseSunshade = baseHost === "sunshade.icu" || baseHost.endsWith(".sunshade.icu")
    const isBaseVotary = baseHost === "votary.app" || baseHost.endsWith(".votary.app")
    const isBaseLocal = baseHost === "localhost" || baseHost === "127.0.0.1"

    const parsed = new URL(cleaned, `https://${baseHost}`)
    const destHost = parsed.hostname.toLowerCase()
    const safeHash = stripCredentialHash(parsed.hash)

    // If absolute URL points to the exact same host as baseHost, extract local path
    if (destHost === baseHost) {
      const safePath = parsed.pathname + parsed.search + safeHash
      if (safePath.startsWith("/") && !safePath.startsWith("//") && !safePath.includes("\\")) {
        return safePath
      }
    }

    // Enforce that destination shares the same cookie apex domain as the callback host
    // to prevent cross-apex cookie loss.
    const isSameApex =
      (isBaseSunshade && (destHost === "sunshade.icu" || destHost.endsWith(".sunshade.icu"))) ||
      (isBaseVotary && (destHost === "votary.app" || destHost.endsWith(".votary.app"))) ||
      (isBaseLocal && (destHost === "localhost" || destHost === "127.0.0.1" || destHost === "votary.app"))

    if (!isSameApex) {
      return "/deliberation"
    }

    // If destination is an approved subdomain within the same apex domain (e.g. deliberation.votary.app),
    // preserve full URL so cross-subdomain navigation reaches the intended host.
    const isApexOrLocal =
      destHost === "votary.app" ||
      destHost === "localhost" ||
      destHost === "127.0.0.1"

    if (!isApexOrLocal && (destHost.endsWith(".votary.app") || destHost.endsWith(".sunshade.icu"))) {
      return parsed.origin + parsed.pathname + parsed.search + safeHash
    }

    const safePath = parsed.pathname + parsed.search + safeHash
    if (!safePath.startsWith("/") || safePath.startsWith("//") || safePath.includes("\\")) {
      return "/deliberation"
    }
    return safePath
  } catch {
    return "/deliberation"
  }
}

/**
 * Parses authentication tokens, PKCE codes, and return destinations from
 * URL hash fragments, query strings, or full URL representations.
 * Tokens are strictly accepted from URL hash fragments only (#access_token=...)
 * to adhere to RFC 6749 and prevent credential retention in query strings/logs.
 */
export function parseCallbackTokens(
  hashOrUrl: string = "",
  searchParamsString: string = "",
  hostname: string = "votary.app"
): ParsedCallbackTokens {
  let hashStr = hashOrUrl || ""
  let searchStr = searchParamsString || ""

  // If a full URL is passed into hashOrUrl, parse both search and hash components
  if (hashStr.includes("?") || hashStr.includes("#") || hashStr.startsWith("http://") || hashStr.startsWith("https://")) {
    try {
      const parsedUrl = new URL(hashStr, "https://votary.app")
      if (!searchStr && parsedUrl.search) {
        searchStr = parsedUrl.search
      }
      if (parsedUrl.hash) {
        hashStr = parsedUrl.hash
      }
    } catch {
      // Fall through to regex extraction if URL constructor fails on raw strings
    }
  }

  // Strip leading '#' and '?' characters
  const cleanHash = hashStr.startsWith("#") ? hashStr.slice(1) : hashStr
  const cleanSearch = searchStr.startsWith("?") ? searchStr.slice(1) : searchStr

  const hashParams = new URLSearchParams(cleanHash)
  const queryParams = new URLSearchParams(cleanSearch)

  // Security standard: Tokens are extracted exclusively from URL hash fragments (#access_token=...)
  // to prevent exposing credentials in server logs, HTTP referrers, and browser query history.
  // Query parameters are reserved for authorization code exchange (?code=...), errors, and return_to.
  const accessToken = hashParams.get("access_token") || null
  const refreshToken = hashParams.get("refresh_token") || null
  const code = queryParams.get("code") || hashParams.get("code") || null

  // Target redirect destination (check explicit next before opaque OAuth state)
  const rawReturnTo =
    hashParams.get("return_to") ||
    hashParams.get("redirect") ||
    hashParams.get("next") ||
    hashParams.get("state") ||
    queryParams.get("return_to") ||
    queryParams.get("redirect") ||
    queryParams.get("next") ||
    queryParams.get("state") ||
    "/deliberation"

  const returnTo = sanitizeReturnTo(rawReturnTo, hostname)

  // Error handling
  const error =
    hashParams.get("error") || queryParams.get("error") || null
  const errorDescription =
    hashParams.get("error_description") ||
    queryParams.get("error_description") ||
    null

  return {
    accessToken,
    refreshToken,
    code,
    returnTo,
    error,
    errorDescription,
  }
}

/**
 * Validates the Anti-Sybil claim 'is_human_verified' on the decoded JWT user metadata,
 * app_metadata, and verification tier rules.
 */
export function verifyAntiSybilClaim(
  tokenOrPayload: string | SSOTokenPayload | null | undefined
): AntiSybilVerification {
  if (!tokenOrPayload) {
    return {
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "quarantined",
      userId: null,
    }
  }

  const payload =
    typeof tokenOrPayload === "string"
      ? decodeJWT(tokenOrPayload)
      : tokenOrPayload

  if (!payload) {
    return {
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "quarantined",
      userId: null,
    }
  }

  const proof = extractAntiSybilProof(payload)
  // Hard gate: Slashed or quarantined trust states strictly negate human verification
  const isHumanVerified = Boolean(proof.isHuman && proof.trustState === "active")

  const userId = payload.sub || payload.id || payload.user_id || null

  return {
    isHumanVerified,
    verificationTier: proof.verificationTier,
    trustState: proof.trustState,
    userId,
  }
}

/**
 * Builds client-side cookie assignment strings for the votary.app apex domain.
 * Note: Sensitive bearer and refresh credentials are kept in HttpOnly server cookies.
 * Client cookies only carry non-sensitive session presence indicators.
 */
export function getClientCookieStrings(
  _accessToken?: string | null,
  _refreshToken?: string | null,
  hostname: string = "votary.app"
): string[] {
  const cookieOpts = getCrossDomainCookieOptions(hostname)
  const isHttps = typeof window !== "undefined" ? window.location.protocol === "https:" : true

  const domainPart = cookieOpts.domain ? `; domain=${cookieOpts.domain}` : ""
  const securePart = isHttps ? "; Secure" : ""
  const maxAgePart = "; max-age=604800" // 7 days
  const sameSitePart = "; SameSite=Lax; path=/"

  return [
    `votary_session_active=true${domainPart}${sameSitePart}${maxAgePart}${securePart}`,
  ]
}

/**
 * Expires any legacy host-only or domain-scoped Supabase auth cookies in document.cookie
 * so browser refreshes and server requests never read split cookie scopes.
 */
export function clearBrowserSupabaseCookies(hostname: string = "votary.app"): void {
  if (typeof document === "undefined" || !document.cookie) return

  const cookieOpts = getCrossDomainCookieOptions(hostname)
  const isHttps = typeof window !== "undefined" ? window.location.protocol === "https:" : true
  const securePart = isHttps ? "; Secure" : ""

  const names = document.cookie
    .split("; ")
    .map((chunk) => chunk.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name && name.startsWith("sb-") && name.includes("-auth-token")))

  for (const name of names) {
    document.cookie = `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${securePart}`
    if (cookieOpts.domain) {
      document.cookie = `${name}=; Path=/; domain=${cookieOpts.domain}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${securePart}`
    }
  }
}

/**
 * Orchestrates full cross-domain session hydration pipeline.
 */
export async function processCallbackAuthentication({
  hash,
  search,
  hostname,
  exchangeCode,
  setSession,
  persistServerSession,
}: ProcessCallbackParams): Promise<ProcessCallbackResult> {
  const tokens = parseCallbackTokens(hash, search, hostname)

  if (tokens.error) {
    return { success: false, error: tokens.errorDescription || tokens.error }
  }

  let activeAccessToken = tokens.accessToken
  let activeRefreshToken = tokens.refreshToken

  if (!activeAccessToken && tokens.code && exchangeCode) {
    try {
      const res = await exchangeCode(tokens.code)
      if (!res?.access_token) {
        return { success: false, error: "Failed to exchange authorization code for session" }
      }
      activeAccessToken = res.access_token
      activeRefreshToken = res.refresh_token || null
    } catch (err: any) {
      return { success: false, error: err?.message || "Code exchange failure" }
    }
  }

  if (!activeAccessToken) {
    return { success: false, error: "No authentication tokens found in callback parameters." }
  }

  verifyAntiSybilClaim(activeAccessToken)

  if (!persistServerSession) {
    return {
      success: false,
      error: "Server session persistence handler is required to establish authentication",
    }
  }

  // Verify and persist server session BEFORE mutating existing browser cookies
  // so forged/failed callbacks never erase a visitor's active session.
  try {
    const serverRes = await persistServerSession(activeAccessToken, activeRefreshToken)
    if (serverRes && typeof serverRes === "object") {
      if (!serverRes.success) {
        return {
          success: false,
          error: serverRes.error || "Server session hydration failed",
        }
      }
      if (serverRes.accessToken) {
        activeAccessToken = serverRes.accessToken
      }
      if (serverRes.refreshToken !== undefined) {
        activeRefreshToken = serverRes.refreshToken
      }
    }
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to persist server session",
    }
  }

  clearBrowserSupabaseCookies(hostname)

  if (setSession) {
    try {
      const updatedSession = await setSession({
        access_token: activeAccessToken,
        refresh_token: activeRefreshToken || undefined,
      })
      if (updatedSession && typeof updatedSession === "object") {
        if (updatedSession.access_token) {
          activeAccessToken = updatedSession.access_token
        }
        if (updatedSession.refresh_token) {
          activeRefreshToken = updatedSession.refresh_token
        }
      }
    } catch {
      // Non-blocking client fallback
    }
  }

  try {
    const cookieStrings = getClientCookieStrings(activeAccessToken, activeRefreshToken, hostname)
    if (typeof document !== "undefined") {
      cookieStrings.forEach((c) => {
        document.cookie = c
      })
    }
  } catch {
    // Browser environment safety guard
  }

  return { success: true, destination: tokens.returnTo || "/deliberation" }
}
