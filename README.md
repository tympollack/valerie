# Valerie — The Votary

Valerie is the civic consensus engine of SunShade Systems. It polls verified humans
on live civic questions using sealed bivariate votes, then compiles cross-spectrum
agreement into public, tamper-evident decrees.

- Production: `https://valerie.sunshade.icu`
- Staging: `https://valerie-stag.sunshade.icu`

## Documentation

Full documentation lives in [`docs/`](docs/index.mdx) and is published through the
SunShade docs portal:

- [Overview](docs/index.mdx) — what the service does and how it connects.
- [Architecture](docs/architecture.mdx) — data flows, schema boundaries, and security invariants.
- [Setup](docs/setup.mdx) — zero-secret local setup and pre-PR verification.

## Quick start

```powershell
npm install
npm run dev
```

The app boots with no secrets in a degraded demo mode. For full functionality,
copy `.env.example` to `.env.local` and fill in your Supabase project values. See
[docs/setup.mdx](docs/setup.mdx) for the variable reference and verification
commands.

## Contributing

Pull requests target the `staging` branch. Read [`AGENTS.md`](AGENTS.md) for the
non-negotiable rules that bind contributors and AI agents, then run the pre-PR
checks: `npx tsc --noEmit`, `npm test`, and `npm run build`.

## Adding UI components

This project uses shadcn/ui. To add components, run:

```bash
npx shadcn@latest add button
```

This places UI components in the `components` directory. Import them as:

```tsx
import { Button } from "@/components/ui/button";
```
