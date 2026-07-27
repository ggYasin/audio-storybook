# قصه‌ها — Storybook Audio App

A Persian-first, fully-RTL, mobile-focused **web app**. One owner (a parent) records themselves
reading books; children play those recordings back in a simple, kid-friendly interface with the
book's page images turning in sync with the audio.

Single-user · server-backed (server is the source of truth) · no offline/sync. See
[`docs/requirements.md`](./docs/requirements.md) for product behavior and
[`docs/design.md`](./docs/design.md) for the visual design + Persian glossary.

## Tech stack

| Concern | Choice |
|---|---|
| Framework | **Next.js 15** (App Router) + React 19 + TypeScript |
| Database | **PostgreSQL 18** via **Prisma 7** and the `pg` driver |
| Media | Stored on the **server filesystem**, streamed through an **authenticated** route |
| Auth | Single username/password → signed **httpOnly cookie** (`jose`, HS256) |
| Styling | **Tailwind CSS**, RTL logical properties, design tokens from `design.md` |
| Fonts | **Vazirmatn** + **Baloo Bhaijaan 2**, shipped locally (no CDN — reachable from Iran) |
| Server state | **TanStack Query** · Validation: **Zod** · Icons: **lucide-react** |
| Audio | `MediaRecorder` (record), Web Audio API (waveform + WAV trim), `<audio>` (playback) |

Everything is self-hostable — important for the target audience (Iran): fonts are bundled, media
remains local, PostgreSQL is under your control, and there is no third-party API call.

## Quick start

```bash
# 1. Install
pnpm install            # or: npm install

# 2. Configure — copy the example env and set a real SESSION_SECRET + credentials
cp .env.example .env
#   Generate a session secret:
#   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 3. Start PostgreSQL, create the schema, and add demo data
docker compose up -d postgres
pnpm db:deploy          # apply migrations
pnpm db:seed            # optional: browsable demo (4 groups, a book, a reading)

# 4. Run
pnpm dev                # http://localhost:3000
```

Sign in with the credentials from `.env` (defaults: `parent` / `changeme` — change these).

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `DB_ADRESS` | PostgreSQL hostname (Runflare uses this spelling). |
| `DB_NAME` | PostgreSQL database name. |
| `DB_USERNAME` / `DB_PASSWORD` | PostgreSQL credentials. |
| `DATABASE_URL` | Optional complete PostgreSQL URL; takes precedence over component variables. |
| `DB_PORT` / `DB_SSLMODE` / `DB_SCHEMA` | Optional connection overrides; defaults are `5432`, `disable`, and `public`. |
| `DB_POOL_MAX` | Maximum application pool size; defaults to `10`. |
| `PERSISTENT_STORAGE_PATH` | Directory for durable media. Defaults to `./data` locally and `/storage` in production. |
| `MEDIA_ROOT` | Optional media directory override. If unset, derived as `$PERSISTENT_STORAGE_PATH/media`. |
| `APP_USERNAME` | The single owner's username. |
| `APP_PASSWORD` | Owner password (plain; hashed in memory). Use for simple setups. |
| `APP_PASSWORD_HASH` | Alternative to `APP_PASSWORD`: a scrypt hash (`scrypt:salt:hash`). Preferred in production. |
| `SESSION_SECRET` | **Required.** Long random string signing the session cookie. |

PostgreSQL and `data/media/` are both durable state and must be backed up. Local media is
gitignored.

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start the dev server. |
| `pnpm build` | Generate Prisma client and build for production. |
| `pnpm start` | Run the production server (after `build`). |
| `pnpm typecheck` | `tsc --noEmit`. |
| `pnpm lint` | Next/ESLint. |
| `pnpm db:migrate` | Create/apply a dev migration. |
| `pnpm db:deploy` | Apply migrations (production). |
| `pnpm db:seed` | Seed browsable demo data. |

## Deployment

The app is a standard Next.js server plus one writable persistent directory. On any Node host:

```bash
pnpm install
pnpm build
pnpm db:deploy    # run when PostgreSQL connection variables point at the target database
pnpm start        # serves on $PORT (default 3000)
```

Requirements: Node 20+, PostgreSQL 18, a persistent writable media volume, and a strong
`SESSION_SECRET`. Put it behind HTTPS (the session cookie is `secure` in production).

### Docker / PaaS

Build and run the provided image with a persistent volume mounted at `/storage`:

```bash
docker build -t storybook-audio-app .
docker run --rm -p 3000:3000 \
  -e DB_ADRESS=postgres.internal \
  -e DB_NAME=storybook \
  -e DB_USERNAME=storybook \
  -e DB_PASSWORD=change-this \
  -e SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")" \
  -e APP_USERNAME=parent \
  -e APP_PASSWORD=changeme \
  -v "$PWD/data:/storage" \
  storybook-audio-app
```

For PaaS providers, set `PERSISTENT_STORAGE_PATH` when the mounted media disk is not `/storage`.
The container verifies PostgreSQL 18, performs the versioned one-time greenfield storage reset,
runs `prisma migrate deploy`, optionally seeds when `SEED_DATABASE=true`, then starts Next.js on
`$PORT`. The reset marker prevents later restarts from erasing new media.

## Architecture notes

- **RTL everywhere.** `dir="rtl"` at the root; the seek/scrub bars are the deliberate LTR
  exception (elapsed left, total right). All user-facing digits render as Persian numerals at the
  presentation layer only (`src/lib/persian.ts`) — stored data stays ASCII.
- **Strings** live in one glossary (`src/lib/strings.ts`), mirroring `design.md §7`, so a future
  locale is a single-file swap.
- **Soft delete.** Every entity carries `deletedAt`; deletes are recoverable and hidden from all
  queries. Deleting a reader that still has readings is blocked.
- **Media is never public** — served only via `/api/media/*` behind the auth middleware, with
  HTTP Range support so audio can seek.
- **Sync points.** Set live while recording (tap «صفحهٔ بعد») or edited afterward («زمان
  صفحه‌ها»). Trimming the start auto-shifts every sync point (`src/lib/sync.ts`).
- **Parent mode** is guarded by an arithmetic challenge — a casual guard to keep a child out of
  edit mode, **not** the security boundary (the app sign-in is).

## Screen map (IDs from `design.md §5`)

Child: `/` (A1 groups) · `/g/[id]` (A2 bookshelf) · `/b/[id]` (A3 reader picker) ·
`/b/[id]/r/[id]` (A4 player + پایان).
Parent: `/parent` (B1 dashboard) · `/parent/g/[id]` (B2 books) · `/parent/b/[id]` (B3 edit) ·
`/parent/b/[id]/readings` (B4) · `/parent/b/[id]/readings/new` (B5 5-step flow) ·
`/parent/readers` (B6) · `/parent/settings` (B8). Plus `/login`.
