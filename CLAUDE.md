# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

Implemeted and updated. The app is a **Next.js 16 (App Router, Webpack build) + React 19 + TypeScript** full-stack web app,
**Prisma 7 + SQLite** (`@prisma/adapter-better-sqlite3`, `better-sqlite3`, `prisma.config.ts`) for data, media stored on the **server filesystem** and streamed through an
authenticated route, cookie-session auth (`jose`), **Tailwind CSS v4** (`@tailwindcss/postcss`, RTL, tokens from `design.md`),
Serwist PWA service worker, and locally-bundled Persian fonts. See [README.md](./README.md) and [AGENTS.md](./AGENTS.md) for full stack & deployment workflows.

The planning docs (below) describe **business logic and app behavior only** and remain the source
of truth for *what* the app does and *how it reads*; the code makes the technical choices.

## Commands

```bash
pnpm install          # install deps (npm also works)
pnpm dev              # dev server → http://localhost:3000
pnpm build            # prisma generate + migrate deploy + next build (production)
pnpm start            # run the production build
pnpm typecheck        # tsc --noEmit
pnpm lint             # next lint (ESLint)
pnpm db:migrate       # create/apply a dev migration
pnpm db:deploy        # apply migrations (production)
pnpm db:seed          # seed browsable demo data
```

There is no unit-test suite yet; verification is via `pnpm typecheck` + `pnpm build` plus manual
end-to-end smoke testing of the API (auth, media streaming, CRUD). Runtime state (SQLite DB + all
uploaded media) lives under `./data/` (gitignored) — back that directory up.

## Code layout

- `src/app/**` — routes. Child: `/`, `/g/[groupId]`, `/b/[bookId]`, `/b/[bookId]/r/[readingId]`.
  Parent: `/parent`, `/parent/g/[groupId]`, `/parent/b/[bookId]`, `.../readings`, `.../readings/new`,
  `/parent/readers`, `/parent/settings`. API under `src/app/api/**`. Screen IDs from `design.md §5`
  are noted in each page's top comment.
- `src/lib/**` — `strings.ts` (Persian glossary = UI string source of truth), `persian.ts`
  (digit/duration formatting), `auth.ts`, `media.ts`, `db.ts`, `validation.ts` (Zod), `hooks.ts`
  (React Query), `audio.ts` + `sync.ts` (WAV trim + sync-point shifting), `themes.ts`, `types.ts`.
- `src/components/**` — shared UI (`ui.tsx`, `overlays.tsx`, `forms.tsx`) and feature components
  (player/recorder/trim/timestamp editors, sortable page grid, parent gate, form sheets).
- `prisma/schema.prisma` — Group / Book / Page / Reading / ReaderProfile / SyncPoint, all with
  soft-delete (`deletedAt`).

## Documentation map

Planning docs are split by concern:

- **[docs/requirements.md](./docs/requirements.md)** — product/business requirements: what the app must do, the domain model, functional requirements, localization/RTL requirements. Technology-agnostic by design.
- **[docs/design.md](./docs/design.md)** — UI/visual design: art direction, color/type tokens, the finalized hi-fi screen layouts (with stable A/B/C screen IDs), user flows, and the **Persian terminology glossary** (source of truth for UI strings). Derived from the interactive prototype at [docs/design/storybook-design-package.html](./docs/design/storybook-design-package.html) (open in a browser).

Read requirements.md for the behavior and design.md for how a screen looks and reads before implementing a feature. Keep new decisions in the file that matches their concern.

## Orientation (see the docs above for full detail)

- **Product:** Persian (Farsi), fully RTL storybook audio app — a parent records themselves reading books; children play recordings back with page images synced to the audio. It is a **mobile-focused web app** (runs in the browser; there is no native app).
- **Single-user & server-backed:** the app has exactly one owner — not multi-tenant, no family accounts. A username/password the owner sets authenticates the app. The **server is the source of truth** for all records and media. The child-mode read path supports **offline playback and PWA installation** via a Serwist service worker + IndexedDB storage engine for downloaded books. Parent-mode content management remains online-only.

- **Two modes, one gate:** a default **child mode** (browse/listen only) and a **parent mode** (full content management). Switching into parent mode is guarded by a **simple arithmetic challenge** («۳ + ۵ = ؟») so a child can't casually reach edit/delete actions — it's a casual guard, not the security boundary (the app sign-in is).
- **RTL/Persian is a hard constraint, not a skin:** all UI text is Persian (including any server-generated text), logical layout direction throughout, playback icons don't mirror but directional icons do, digits render as Persian numerals at the presentation layer. Details: [requirements.md §6](./docs/requirements.md#6-localization--rtl-requirements).
- **Data model:** the entities are Group / Book / Reading / Reader profile; each needs a stable ID and created/modified timestamps, with soft-delete for recoverable removal. See [requirements.md §3](./docs/requirements.md#3-domain-model).
