import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react"
import React from "react"
import { AuthProvider, useAuth } from "@/components/auth/AuthProvider"
import { UserNav } from "@/components/valerie/UserNav"
import { UserMenu } from "@/components/navigation/UserMenu"
import { Header } from "@/components/nav/Header"
import { SettingsView } from "@/components/valerie/SettingsView"
import { BivariatePollCard } from "@/components/valerie/BivariatePollCard"
import { usePollAuth } from "@/hooks/usePollAuth"
import type { UserContext } from "@/app/actions/auth"

// Mock next/navigation
const mockRefresh = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}))

// Mock auth actions
const mockHydrateSessionAction = vi.fn().mockResolvedValue({
  success: true,
  userId: "usr-fragment-1",
  isHumanVerified: true,
})
const mockRevalidateUserContextAction = vi.fn().mockResolvedValue({
  authenticated: true,
  userId: "usr-sync-1",
  email: "citizen@sunshade.icu",
  displayName: "Citizen Sync",
  isHumanVerified: false,
  verificationTier: "UNVERIFIED",
  trustState: "active",
})

vi.mock("@/app/actions/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/actions/auth")>()
  return {
    ...actual,
    signOutAction: vi.fn().mockResolvedValue({ success: true }),
    hydrateSessionAction: (...args: any[]) => mockHydrateSessionAction(...args),
    revalidateUserContextAction: (...args: any[]) => mockRevalidateUserContextAction(...args),
  }
})

// Mock vote actions for BivariatePollCard
vi.mock("@/app/actions/vote", () => ({
  castVote: vi.fn().mockResolvedValue({ success: true }),
  submitVote: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock("@/app/actions/valerieFlagActions", () => ({
  flagPollWithCommitGate: vi.fn().mockResolvedValue({ success: true }),
  VALID_FLAG_REASONS: ["LOADED_FRAMING", "FALSE_DICHOTOMY", "DISPUTED_PREMISE", "LOCALE_MISMATCH"],
}))

// Mock Supabase client
const mockRefreshSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null })
const mockGetUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null })
const mockSetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null })
const mockRpc = vi.fn().mockResolvedValue({ data: false, error: null })
let authCallback: ((event: string, session: any) => void) | null = null
const authCallbacks: Array<(event: string, session: any) => void> = []

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      refreshSession: mockRefreshSession,
      getUser: mockGetUser,
      setSession: mockSetSession,
      signOut: vi.fn().mockResolvedValue({ error: null }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn((cb) => {
        authCallback = cb
        authCallbacks.push(cb)
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
    },
    schema: () => ({
      rpc: mockRpc,
    }),
    rpc: mockRpc,
  }),
}))

describe("TASK-VAL-HUB-VERIFY-SYNC: Hub Verification Session Sync", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authCallback = null
    authCallbacks.length = 0
  })

  it("AuthProvider refreshes session and queries authoritative RPC on window focus", async () => {
    const unverifiedUserContext: UserContext = {
      authenticated: true,
      userId: "usr-sync-test",
      email: "sync@sunshade.icu",
      displayName: "Sync User",
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    // When focus occurs, authoritative RPC flips is_human_verified to true
    mockRpc.mockResolvedValueOnce({ data: true, error: null })
    mockGetUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "usr-sync-test",
          email: "sync@sunshade.icu",
          app_metadata: { is_human: true, anti_sybil_verified: true, trust_state: "active" },
          user_metadata: {},
        },
      },
      error: null,
    })

    function Consumer() {
      const auth = useAuth()
      return (
        <div>
          <span data-testid="verified-status">
            {auth?.userContext.isHumanVerified ? "VERIFIED" : "UNVERIFIED"}
          </span>
        </div>
      )
    }

    render(
      <AuthProvider initialUserContext={unverifiedUserContext}>
        <Consumer />
      </AuthProvider>
    )

    expect(screen.getByTestId("verified-status")).toHaveTextContent("UNVERIFIED")

    // Simulate returning to tab (focus)
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })

    expect(mockRefreshSession).toHaveBeenCalled()
    expect(mockGetUser).toHaveBeenCalled()
    expect(mockRefresh).toHaveBeenCalled()

    await waitFor(() => {
      expect(screen.getByTestId("verified-status")).toHaveTextContent("VERIFIED")
    })
  })

  it("UserNav synchronizes verification on visibilitychange event", async () => {
    const unverifiedContext: UserContext = {
      authenticated: true,
      userId: "usr-nav-sync",
      email: "navsync@sunshade.icu",
      displayName: "Nav Sync",
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    mockRpc.mockResolvedValueOnce({ data: true, error: null })
    mockGetUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "usr-nav-sync",
          email: "navsync@sunshade.icu",
          app_metadata: { is_human: true, anti_sybil_verified: true, trust_state: "active" },
          user_metadata: {},
        },
      },
      error: null,
    })

    render(<UserNav initialUserContext={unverifiedContext} />)
    expect(screen.getByText("Setup Needed")).toBeInTheDocument()

    // Simulate tab becoming visible
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      writable: true,
      configurable: true,
    })

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"))
    })

    expect(mockRefreshSession).toHaveBeenCalled()
    expect(mockRefresh).toHaveBeenCalled()

    await waitFor(() => {
      expect(screen.getByText("Verified Human")).toBeInTheDocument()
    })
  })

  it("AuthProvider does not trigger verification round trips on focus or visibilitychange for unauthenticated guests", async () => {
    const guestContext: UserContext = {
      authenticated: false,
      userId: null,
      email: null,
      displayName: null,
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    render(
      <AuthProvider initialUserContext={guestContext}>
        <div>Guest View</div>
      </AuthProvider>
    )

    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      writable: true,
      configurable: true,
    })

    await act(async () => {
      window.dispatchEvent(new Event("focus"))
      document.dispatchEvent(new Event("visibilitychange"))
    })

    expect(mockRefreshSession).not.toHaveBeenCalled()
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it("AuthProvider syncs UserMenu immediately when onAuthStateChange signs in a verified citizen", async () => {
    const unauthContext: UserContext = {
      authenticated: false,
      userId: null,
      email: null,
      displayName: null,
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    render(
      <AuthProvider initialUserContext={unauthContext}>
        <UserMenu initialUserContext={unauthContext} />
      </AuthProvider>
    )

    expect(screen.getByText(/Sign In/i)).toBeInTheDocument()

    act(() => {
      authCallback?.("SIGNED_IN", {
        user: {
          id: "usr-sync-citizen-1",
          email: "citizen@sunshade.icu",
          user_metadata: { full_name: "Synced Citizen" },
          app_metadata: { is_human: true, verification_tier: "ANCHOR", trust_state: "active" },
        },
      })
    })

    await waitFor(() => {
      expect(screen.getByText(/Synced Citizen/i)).toBeInTheDocument()
      expect(screen.getByText(/Verified Human/i)).toBeInTheDocument()
    })
  })

  it("does not trigger duplicate focus revalidation requests when UserMenu is inside AuthProvider", async () => {
    const unverifiedContext: UserContext = {
      authenticated: true,
      userId: "usr-dedup-1",
      email: "dedup@sunshade.icu",
      displayName: "Dedup User",
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    render(
      <AuthProvider initialUserContext={unverifiedContext}>
        <UserMenu initialUserContext={unverifiedContext} />
      </AuthProvider>
    )

    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })

    expect(mockRefreshSession).toHaveBeenCalledTimes(1)
    expect(mockRevalidateUserContextAction).toHaveBeenCalledTimes(1)
  })

  it("propagates RPC-only verification from UserNav to usePollAuth without page reload", async () => {
    const initialUnverified: UserContext = {
      authenticated: true,
      userId: "usr-rpc-sync-1",
      email: "voter@sunshade.icu",
      displayName: "Voter One",
      isHumanVerified: false,
      verificationTier: "UNVERIFIED",
      trustState: "active",
    }

    mockRpc.mockResolvedValue({ data: true, error: null })

    function PollAuthConsumer({ pageCtx }: { pageCtx: UserContext }) {
      const resolved = usePollAuth(pageCtx)
      return (
        <span data-testid="poll-auth-verified">
          {resolved?.isHumanVerified ? "CAN_VOTE" : "NEEDS_VERIFY"}
        </span>
      )
    }

    render(
      <AuthProvider initialUserContext={initialUnverified}>
        <UserNav initialUserContext={initialUnverified} />
        <PollAuthConsumer pageCtx={initialUnverified} />
      </AuthProvider>
    )

    expect(screen.getByTestId("poll-auth-verified")).toHaveTextContent("NEEDS_VERIFY")
    expect(authCallbacks.length).toBeGreaterThanOrEqual(2)

    await act(async () => {
      for (const cb of authCallbacks) {
        cb("SIGNED_IN", {
          user: {
            id: "usr-rpc-sync-1",
            email: "voter@sunshade.icu",
            app_metadata: { is_human: false, verification_tier: "UNVERIFIED", trust_state: "active" },
            user_metadata: { display_name: "Voter One" },
          },
        })
      }
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.getByTestId("poll-auth-verified")).toHaveTextContent("CAN_VOTE")
    })
  })
})

describe("TASK-VAL-VERIFY-COPY-PAP-TEST: Plain-Language Civic Copy", () => {
  const unverifiedContext: UserContext = {
    authenticated: true,
    userId: "usr-pap-test",
    email: "citizen@sunshade.icu",
    displayName: "Jane Citizen",
    isHumanVerified: false,
    verificationTier: "UNVERIFIED",
    trustState: "active",
  }

  it("replaces technical jargon with accessible plain-language copy", () => {
    render(<UserMenu initialUserContext={unverifiedContext} />)

    // 1. Navbar pill subtitle: Setup Needed
    expect(screen.getByText("Setup Needed")).toBeInTheDocument()
    expect(screen.queryByText(/^Unverified$/)).not.toBeInTheDocument()

    // Open menu
    const trigger = screen.getByRole("button", { name: /User Account Menu/i })
    fireEvent.click(trigger)

    // 2. Dropdown status pill: Voter Status: Unconfirmed
    expect(screen.getByText("Voter Status: Unconfirmed")).toBeInTheDocument()
    expect(screen.queryByText("Unverified Identity")).not.toBeInTheDocument()

    // 3. Warning heading: Confirm Your Account to Vote:
    expect(screen.getByText(/Confirm Your Account to Vote/i)).toBeInTheDocument()
    expect(screen.queryByText(/Verification Required:/i)).not.toBeInTheDocument()

    // 4. Warning body: plain-language 6th-grade civic explanation
    expect(
      screen.getByText(
        /To ensure one person equals one vote and keep bots out, please confirm your identity on your SunShade Hub profile\./i
      )
    ).toBeInTheDocument()

    // 5. Primary CTA button: Confirm Identity on Hub
    const ctaButton = screen.getByRole("link", { name: /Confirm Identity on Hub/i })
    expect(ctaButton).toBeInTheDocument()
    expect(screen.queryByText("Complete Verification on Hub")).not.toBeInTheDocument()

    // 6. Outbound link contains redirectTo
    expect(ctaButton.getAttribute("href")).toContain("redirectTo=")
  })
})

describe("TASK-VAL-VERIFY-UI-WCAG-SPACE: De-Cramp Menu, Contrast & Inline Gate", () => {
  const unverifiedContext: UserContext = {
    authenticated: true,
    userId: "usr-wcag-test",
    email: "wcag@sunshade.icu",
    displayName: "WCAG Tester",
    isHumanVerified: false,
    verificationTier: "UNVERIFIED",
    trustState: "active",
  }

  it("eliminates redundant Tier monospace badge and applies spacious padding in UserMenu", () => {
    render(<UserMenu initialUserContext={unverifiedContext} />)
    const trigger = screen.getByRole("button", { name: /User Account Menu/i })
    fireEvent.click(trigger)

    // Status is only stated once — redundant monospace tier badge is eliminated
    expect(screen.queryByText(/Tier: UNVERIFIED/i)).not.toBeInTheDocument()

    // Warning body text has high-contrast class text-slate-100 (>7:1 AAA)
    const warningBody = screen.getByText(/To ensure one person equals one vote/i)
    expect(warningBody).toHaveClass("text-slate-100")

    // CTA button has >=44px touch target (min-h-[44px]), amber fill, and focus ring
    const ctaButton = screen.getByRole("link", { name: /Confirm Identity on Hub/i })
    expect(ctaButton).toHaveClass("min-h-[44px]")
    expect(ctaButton).toHaveClass("bg-amber-400")
    expect(ctaButton).toHaveClass("text-slate-950")
    expect(ctaButton).toHaveClass("focus-visible:ring-2")
  })

  it("moves focus into the UserNav popover when opened", async () => {
    render(<UserNav initialUserContext={unverifiedContext} />)

    const trigger = screen.getByRole("button", { name: /User Account Menu/i })
    trigger.focus()
    fireEvent.click(trigger)

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("link", { name: /Confirm Identity on Hub/i })
      )
    })
  })

  it("declutters top Header by omitting debug icon pills", () => {
    render(<Header userContext={unverifiedContext} />)

    // The top navbar remains calm and scannable — debug icon pills are omitted
    expect(screen.queryByLabelText("Anti-Bandwagoning")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("SHA-256 AI Active")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Internal Telemetry Kernel: v2.4-alpha")).not.toBeInTheDocument()
  })

  it("renders system diagnostics and telemetry kernel inside SettingsView", () => {
    render(<SettingsView userContext={unverifiedContext} />)

    expect(screen.getByText("System Diagnostics & Deliberation Telemetry")).toBeInTheDocument()
    expect(screen.getByText("Telemetry Kernel")).toBeInTheDocument()
    expect(screen.getByText("Anti-Bandwagoning")).toBeInTheDocument()
    expect(screen.getByText("SHA-256 AI Attestation")).toBeInTheDocument()
  })

  it("displays calm, inline ballot verification gate above submit button when unverified user interacts with Likert scale", () => {
    render(
      <BivariatePollCard
        pollId="poll-inline-gate"
        questionText="Should public transit fares be subsidized?"
        userContext={unverifiedContext}
      />
    )

    // Initially prior to interaction, inline gate is not active
    expect(screen.queryByTestId("inline-verification-gate")).not.toBeInTheDocument()

    // User interacts with Likert scale
    const agreeBtn = screen.getByRole("radio", { name: "Agree" })
    fireEvent.click(agreeBtn)

    // Inline gate becomes visible directly above the submit button
    const inlineGate = screen.getByTestId("inline-verification-gate")
    expect(inlineGate).toBeInTheDocument()
    expect(inlineGate).toHaveTextContent("Confirm Your Account to Vote")
    expect(inlineGate).toHaveTextContent("To ensure one person equals one vote and keep bots out")

    // Verify direct CTA link on inline gate
    const inlineCta = screen.getAllByRole("link", { name: /Confirm Identity on Hub/i })
    expect(inlineCta.length).toBeGreaterThanOrEqual(1)
    expect(inlineCta[0].getAttribute("href")).toContain("redirectTo=")
    expect(inlineCta[0]).toHaveClass("min-h-[44px]")
    expect(inlineCta[0]).toHaveClass("bg-amber-400")
    expect(inlineCta[0]).toHaveClass("text-slate-950")
  })

  it("sanitizes plaintext access_token and refresh_token from window.location.hash on client mount", () => {
    const replaceStateSpy = vi.spyOn(window.history, "replaceState").mockImplementation(() => {})
    window.location.hash = "#access_token=eyJhbGciOiJFUzI1Ni...&refresh_token=refresh_secret&token_type=bearer"

    render(
      <AuthProvider initialUserContext={unverifiedContext}>
        <div>Deliberation Protected</div>
      </AuthProvider>
    )

    expect(replaceStateSpy).toHaveBeenCalledWith(
      null,
      "",
      window.location.pathname + (window.location.search || "")
    )
    replaceStateSpy.mockRestore()
  })
})
