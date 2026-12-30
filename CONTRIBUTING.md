# Contributing to Project Valerie (The Votary)

Thank you for helping build calm, verifiable civic deliberation. Read this guide and [AGENTS.md](AGENTS.md) before opening a pull request.

## The 20-Hour Sovereign Baseline

SunShade Systems runs on an asynchronous, self-scheduled **20-hour sovereign baseline** designed to prevent burnout.

- Work on your own schedule and communicate in written PRs and tracker comments.
- Do not expect synchronous meetings or off-hours replies.
- Keep pull requests small, single-purpose, and easy to review in one sitting.

## Bounty Claim Lifecycle (`track.sunshade.icu`)

Open contributor tasks carry the `bounty-candidate` label on `https://track.sunshade.icu`.

1. **Claim a task:** Assign a single `bounty-candidate` item on the tracker before writing code.
2. **Respect lease windows:**
   - **4-hour lease** — micro-chores (docs, copy fixes, small test additions).
   - **24-hour lease** — standard tasks (components, utilities, targeted bug fixes).
   - Unpushed leases expire automatically so other contributors are not blocked.
3. **Branch off `staging`:** Create a focused branch named `feat/<TASK-REF-ID>` or `fix/<TASK-REF-ID>`.
4. **Target `staging` in PRs:** Never open contributor PRs against `main`. Production releases promote from `staging` only.
5. **Link the task ID:** Include the exact `external_ref_id` (for example, `[TASK-VAL-DOCS-CONTRIBUTING]`) in your commit message and PR description.

## Developer Certificate of Origin (DCO)

Every commit must include a DCO sign-off certifying you wrote or have the right to submit the code:

```bash
git commit -s -m "feat(valerie): [TASK-VAL-EXAMPLE] concise summary"
```

## Off-Limits Directories

Do not modify these founder-only paths in external bounty PRs (see [ARCHITECTURE.md](ARCHITECTURE.md)):

- `supabase/migrations/*` (forbidden here — database schema lives in `sunshade-db-platform`)
- `supabase/functions/*`
- `lib/auth/*`
- `middleware.ts`

## NPOV & "Pap Test" UI Standards

Voter-facing copy must pass the **Pap Test**: clear, calm, and readable in one breath without technical background.

- **Neutral Point of View (NPOV):** Never introduce partisan adjectives, leading prompts, or voting recommendations.
- **Zero cryptographic jargon in UI:** Do not show terms like `anti-Sybil`, `nullifier`, or `TIER: UNVERIFIED` inside voter-facing buttons, menus, or prompts.
- **WCAG 2.2 AA/AAA contrast:** Keep warning body copy at `text-slate-100` (`>= 7:1` on dark surfaces) and interactive controls at `min-h-[44px]` touch targets.
- **No fake runtime data:** Never hardcode poll counts, metrics, or live results. Use `NEXT_PUBLIC_VALERIE_MOCK_MODE=true` for offline sandbox development.

## Required Pre-PR Checks

Run all checks locally and fix every error before pushing:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run dod:ui
```

- Always destructure and handle `{ error }` on every Supabase query or mutation.
- Keep `app/**/page.tsx` under `300` lines and other `.ts`/`.tsx` modules under `750` lines (`npm run lint:filesize`).
- Never commit `.env.local`, API keys, or local OS paths.
