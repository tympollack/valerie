# Agent Rules — Project Valerie

These rules bind AI agents and human contributors alike. Full context lives in
[`docs/`](docs/index.mdx); read `docs/architecture.mdx` before touching auth,
database, or cron code.

## Non-negotiables

1. **No `.sql` migrations in this repo.** The `valerie` Postgres schema — tables,
   RPC functions, and row-level security — is owned by the `sunshade-db-platform`
   repository. This repo may only read and write through the existing schema.
   `supabase/seed.sql` is the single grandfathered exception and must stay DDL-free.
2. **Mandatory `{ error }` checks on every Supabase call.** Always destructure and
   handle the error branch. Silent failures corrupt consensus data.
3. **No fake runtime data.** Never hardcode poll results, metrics, user counts, or
   any other fabricated live data. The `simplify-word` fallback definition table is
   the one sanctioned offline fixture.
4. **Pull requests target `staging`.** Never open PRs directly against `main`.
   Production deploys are refused from any branch other than `main`.
5. **Never trust client-supplied identity headers.** The middleware strips
   `x-user-id`, `x-is-human-verified`, `x-verification-tier`, and `x-trust-state`.
   Do not bypass or weaken this.
6. **Never expose `SUPABASE_SERVICE_ROLE_KEY` client-side.** Server-only.
7. **Do not weaken the human-verification gate on voting routes.** It is the
   anti-Sybil backbone of the product.
8. **Never commit secrets.** Use `.env.local`; it is git-ignored.

## Environment and scope facts

- Production is `https://valerie.sunshade.icu`; staging is
  `https://valerie-stag.sunshade.icu`. Use these `-stag` hostnames in examples —
  never hardcode local OS paths or personal machine paths in docs or code.
- SSO sessions live on the shared `.sunshade.icu` cookie domain and are issued by
  `https://hub.sunshade.icu`. Valerie has no login page of its own.
- Documentation must use workspace-relative POSIX paths.

## Verification before PR

```powershell
npx tsc --noEmit
npm test
npm run build
npm run dod:ui
```

`npm test` includes the file-size ratchet: pages are capped at 300 lines, modals at
750, and grandfathered files may only shrink. See `docs/setup.mdx` for details.

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
