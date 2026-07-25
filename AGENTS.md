# AGENTS.md — AI Agent Guidance & Deployment Workflows

This document provides instructions for AI agents operating on this codebase, including building, testing, and deploying to the Runflare PaaS environment.

---

## 1. Project Stack & Architecture

- **Framework**: Next.js 16 (App Router, Server Actions, Webpack builder for Serwist integration)
- **UI & Styling**: React 19, Tailwind CSS v4 (`@tailwindcss/postcss`), Lucide Icons
- **Database**: SQLite with Prisma 7 (`@prisma/adapter-better-sqlite3`, `better-sqlite3`, `prisma.config.ts`)
- **PWA & SW**: `@serwist/next` (Service worker compiled at `src/sw/sw.ts` -> `public/sw.js`)
- **Storage**: Local filesystem under `/storage` (or `./data` in development):
  - Database: `/storage/app.db`
  - Media: `/storage/media/`
- **Telemetry**: Next.js telemetry is explicitly disabled (`NEXT_TELEMETRY_DISABLED=1`).

---

## 2. Environment & Storage Contract

When deployed in container environments (e.g. Runflare Docker App):

- `PERSISTENT_STORAGE_PATH`: Path to persistent volume mount (default: `/storage`).
- `DATABASE_URL`: Set automatically to `file:/storage/app.db` if not provided.
- `MEDIA_ROOT`: Set automatically to `/storage/media` if not provided.
- `SESSION_SECRET`: Set automatically if missing (≥32 chars required).
- `APP_USERNAME` / `APP_PASSWORD`: Single-owner credentials (default `parent` / `parentpassword123`).
- `SEED_DATABASE`: Automatically seeds demo data on a fresh DB if `"true"` (default `"true"`).
- `RESET_STORAGE` / `CLEAN_STORAGE`: If set to `"true"`, completely wipes all files and database under `/storage` on container startup before running migrations and seeding.
- `NEXT_TELEMETRY_DISABLED`: Set to `1`.

---

## 3. Runflare Deployment Workflow

Deployment **must** be executed via SSH to `172.20.1.13` as the target PaaS environment (`runflare` CLI) is pre-configured on that machine.

### Target Details
- **Runflare Project Name**: `fada` (ID: `27932`)
- **Runflare App Name**: `story` (ID: `69924`)
- **App URL**: `https://fada.runflare.run`
- **Exposed Internal Port**: `3000`
- **Persistent Storage Mount**: `/storage`

### Deployment Steps for Agents

#### Step 1: Sync Code to Deployment Machine
Run from the local working directory:
```bash
rsync -avz --delete \
  --exclude 'node_modules' \
  --exclude '.next' \
  --exclude 'data' \
  --exclude '.git' \
  ./ 172.20.1.13:/home/fadaee/0codes/32audioStoryBook-2/
```

#### Step 2: Trigger Runflare Deployment
Run on `172.20.1.13` (always use `-f -y` to force sync all files and skip prompts):
```bash
ssh 172.20.1.13 "cd /home/fadaee/0codes/32audioStoryBook-2 && ~/.local/bin/runflare deploy --project-id 27932 --item-id 69924 --project-name fada --item-name story -f -y"
```

#### Step 3: Run Post-Deployment Automated Verification
Run post-deployment verification on `172.20.1.13` (uses IP resolution `--resolve fada.runflare.run:443:178.239.147.55`):
```bash
ssh 172.20.1.13 "cd /home/fadaee/0codes/32audioStoryBook-2 && ./scripts/verify-deploy.sh"
```

#### Step 4: Lifecycle & Logging Commands
- **Start Service**:
  ```bash
  ssh 172.20.1.13 "cd /home/fadaee/0codes/32audioStoryBook-2 && ~/.local/bin/runflare start -o json --project-id 27932 --item-id 69924"
  ```
- **Restart Service**:
  ```bash
  ssh 172.20.1.13 "cd /home/fadaee/0codes/32audioStoryBook-2 && ~/.local/bin/runflare restart -o json"
  ```
- **View Container Logs**:
  ```bash
  ssh -t 172.20.1.13 "python3 -c \"
  import pty, os, time, subprocess
  master, slave = pty.openpty()
  env = dict(os.environ, TERM='xterm-256color')
  proc = subprocess.Popen(['/home/fadaee/.local/bin/runflare', 'log', '-y'], cwd='/home/fadaee/0codes/32audioStoryBook-2', stdin=slave, stdout=slave, stderr=slave, close_fds=True, env=env)
  time.sleep(5)
  proc.kill()
  print(os.read(master, 20000).decode('utf-8', errors='ignore'))
  \""
  ```

---

## 4. Local Build & Verification Commands

Before deploying, always run local checks:
```bash
pnpm db:generate   # Generate Prisma 7 client from prisma.config.ts & schema
pnpm typecheck     # Verify TypeScript types with 0 errors
pnpm test          # Run unit tests
pnpm build         # Verify Next.js production build (using Next 16 webpack builder)
```
