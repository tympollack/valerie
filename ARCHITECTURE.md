# Architecture & Security Boundaries

This document maps how Project Valerie (The Votary) moves data, protects voter privacy, and enforces repository boundaries.

Read [docs/architecture.mdx](docs/architecture.mdx) for the full table and RPC catalog before changing auth, database, or cron code.

## System Data Flow

```text
GDELT 2.0 + RSS Feeds
        |
        v
workers/valerie-herald-cron (Cloudflare Worker, hourly)
  - Scores cross-source sentiment dispersion (>= 0.27)
  - Triggers Herald ingestion with x-cron-secret / bearer auth
        |
        v
supabase/functions/valerie-herald-agent (Deno Edge Function)
  - Anti-"Flood the Zone" gate discards wedge bait
  - pgvector deduplication merges duplicates within 72h (> 0.90)
  - Dual-agent decomposition + Cynic Referee (< 0.15 bias score)
  - Pre-warms SHA-256 tooltips in valerie.content_cache
        |
        v
Next.js App Router (app/)  <--->  Supabase PostgreSQL + pgvector (valerie schema)
  - Verified humans cast bivariate votes (Likert -2..+2, Confidence 0..100%)
  - Citizens may challenge framing via valerie.poll_flags
  - Votes and flags lock inside a 24-hour blind commit-and-reveal box
        |
        +---> supabase/functions/valerie-cluster-engine (Deno Edge Function)
        |       - Vector clustering & Axis-4 follow-up poll spawning
        |
        +---> Resend Email Pipelines
        |       - POST /api/cron/digest (personalized intake batches)
        |       - supabase/functions/valerie-reveal-notifier (24h unlock alerts)
        |
        v
POST /api/cron/decree & supabase/functions/valerie-decree-cron
  - Compiles cross-spectrum consensus (>= 70%, N >= 250) with SHA-256 Merkle root
  - Serves public SSR dossiers at /decree/[id], PDF exports, and oEmbed badges
```

## Privacy Guarantees

- **24-hour blind commit-and-reveal lockbox.** Votes and premise challenges stay sealed until `now() > locked_until`, blocking bandwagon pressure and premature tally leaks.
- **K-anonymity (`N >= 10` threshold).** `valerie.get_poll_results_by_locale` omits any geographic bucket with fewer than `10` verified participants and automatically rolls up `LOCAL` -> `STATE` -> `NATIONAL`.
- **Coarse H3 resolution-7 and ISO bucketing.** `lib/geo/resolveVoterLocale.ts` maps location headers or metadata to `country_iso`, `admin1_code`, `admin2_code`, and `h3_res7` in ephemeral memory.
- **Zero raw GPS persistence.** Raw latitude and longitude values are discarded immediately after H3 hashing and are never written to PostgreSQL or logs.

## Cross-Domain Authentication & SSO

- **Shared SunShade identity.** Valerie has no login page; `https://hub.sunshade.icu` issues sessions on the shared `.sunshade.icu` cookie domain.
- **Server-side verification.** `middleware.ts` refreshes the Supabase session, validates the Hub JWT, and attaches trusted identity headers only after stripping client-supplied `x-user-id`, `x-is-human-verified`, `x-verification-tier`, and `x-trust-state`.
- **Human-verification gate.** Voting routes and Server Actions require an active, human-verified account; quarantined or slashed accounts fail closed.
- **One-click email tokens.** Action links on `/poll/*` and `/digest/*` use HMAC-signed expiring tokens validated inside `lib/auth/emailTokens.ts`.

## Off-Limits Founder-Only Directories

External contributors and automated bounty workers must **not** modify these paths without founder review:

| Path | Owner & Reason |
| --- | --- |
| `supabase/migrations/*` | **Forbidden in this repo.** The `valerie` Postgres schema, RPCs, and RLS policies live exclusively in `sunshade-db-platform`. |
| `supabase/functions/*` | Server-side Deno Edge Functions wielding service-role keys, AI keys, and autonomous publishing permissions. |
| `lib/auth/*` | Cryptographic SSO handshake, JWT verification, and HMAC email token signing. |
| `middleware.ts` | Request boundary that strips spoofed identity headers and enforces human-verification gates. |

## Core Runtime Invariants

1. **Always check `{ error }` on every Supabase call.** Silent query failures corrupt consensus metrics.
2. **No fake runtime data.** Production queries render empty states when empty; offline fixtures live behind `NEXT_PUBLIC_VALERIE_MOCK_MODE=true`.
3. **Never expose `SUPABASE_SERVICE_ROLE_KEY` client-side.** Keep it strictly in server routes, Edge Functions, and cron workers.
4. **Target `staging` for all pull requests.** Production deployments only run from `main`.
