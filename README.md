# Valerie — The Votary

The Votary (codebase: Project Valerie) is an anti-bandwagoning civic consensus engine built by SunShade Systems to pass the "Pap Test" — clear enough for any resident to read and trust in one breath.

Verified humans weigh in on live civic questions using two sliders: stance (`-2` to `+2`) and conviction (`0%` to `100%`).

Votes stay sealed in a 24-hour blind lockbox so early totals never sway the crowd.

Once the window closes and cross-spectrum agreement clears the threshold, the system seals results into public, tamper-evident Sovereign Citizen Decrees.

- **Production:** `https://valerie.sunshade.icu`
- **Staging:** `https://valerie-stag.sunshade.icu`
- **Sign-in Hub:** `https://hub.sunshade.icu`

## Local Setup (Zero-Secret Mock Sandbox)

You can boot The Votary locally with zero Supabase, AI, or Resend credentials.

```bash
pnpm install
cp .env.example .env.local
npm run seed:mock
pnpm dev
```

In PowerShell, copy the env file with `copy .env.example .env.local`.

Open `http://localhost:3000` once the dev server starts.

Setting `NEXT_PUBLIC_VALERIE_MOCK_MODE=true` in `.env.local` loads deterministic offline polls, locked and unlocked ballots, K-anonymous locale rollups, and a sample decree from `lib/mock/valerieFixtures.ts`.

Run the test suite and file-size guard at any time:

```bash
pnpm test
```

## Full Pre-PR Verification

Run every check below before opening a pull request targeting `staging`:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run dod:ui
```

- `npx tsc --noEmit` verifies TypeScript types across the repository.
- `npm run lint` runs ESLint and the file-size ratchet (`scripts/lint-filesize.mjs`).
- `npm test` runs Vitest and the file-size ratchet (`300` lines for pages, `750` lines for modules/modals).
- `npm run build` produces the production Next.js build.
- `npm run dod:ui` runs the Playwright + axe-core visual and accessibility audit on `/`, `/settings`, and `/admin/valerie/settings`.

## Design Tokens

The Votary uses SunShade's high-contrast dark and cyan palette so text stays sharp on every screen down to `375px`:

| Token / Role | Tailwind Class | Usage |
| --- | --- | --- |
| Primary canvas | `bg-slate-950` | App shell, deliberation cards, popovers. |
| Elevated surface | `bg-slate-900/60` | Secondary cards, input tracks, metric tiles. |
| Primary accent | `text-cyan-400` / `bg-cyan-500` | Interactive focus, lockbox seals, consensus charts. |
| Accent borders | `border-cyan-500/30` | Active cards, tooltips, glassmorphic edges. |
| Primary body text | `text-slate-100` | High-contrast headings and alert body copy (`> 7:1` AAA). |
| Secondary text | `text-slate-400` | Captions, metadata, and helper hints. |
| Action CTA (verify) | `bg-amber-400 hover:bg-amber-300 text-slate-950` | High-contrast AAA verification buttons (`min-h-[44px]`). |
| Verified status | `text-emerald-300` / `bg-emerald-950/40` | Confirmed voter status and active standing. |

## Documentation & Contributor Guides

- [Architecture & Security Boundaries](ARCHITECTURE.md) — system diagram, privacy guarantees, SSO model, and off-limits directories.
- [Contributing Guide](CONTRIBUTING.md) — 20-hour baseline, bounty claims, DCO sign-off, and NPOV copy rules.
- [Agent Directives](AGENTS.md) — non-negotiable engineering rules for humans and AI agents.
- [Docs Portal Overview](docs/index.mdx) — full service overview published to the SunShade docs portal.
- [Docs Portal Architecture](docs/architecture.mdx) — schema tables, RPC contracts, and API routes.
- [Docs Portal Setup](docs/setup.mdx) — environment variable reference and Worker/Edge Function secrets.

## Adding UI Components

This repository uses shadcn/ui with shared SunShade primitives from `@digitalcanopy/ui`:

```bash
npx shadcn@latest add button
```

Import generated components from `@/components/ui/*` and shared primitives from `@/components/canopy/primitives`.
