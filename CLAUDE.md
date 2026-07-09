# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

This repository currently contains only `storybook-app-requirements.md` (the full product/architecture spec) — no code has been written yet and there is no build/test tooling to run. When implementation starts, update this file with real commands (dev server, lint, test, single-test invocation, Android/Capacitor build) and remove this section.

## What this app is

A Persian-language (Farsi), fully RTL storybook audio app: parents record themselves reading books aloud; children play the recordings back with page images that turn in sync with the audio. Single React + TypeScript codebase shipping as both a web app and an Android app via Capacitor.

Delivery is phased:
- **Phase 1 (v1):** fully offline, local-only, file-based backup/restore.
- **Phase 2 (v2):** server-backed family accounts and cloud sync.

Full detail lives in `storybook-app-requirements.md` — read it before implementing any feature; the summary below only covers what's needed to orient across files.

## Core architecture

- **Client:** Vite + React + TypeScript SPA. The same bundle runs in the browser and inside the Capacitor Android shell — there is no separate native codebase.
- **Platform abstraction layer:** platform-specific capabilities (biometric auth, file storage, share sheet, audio trim/export) must sit behind small interfaces with a web implementation and a Capacitor implementation. Everything else (UI, data model, player, sync logic) is shared and platform-agnostic — new features should be written against the abstraction, not against `navigator.*` or Capacitor APIs directly.
- **Local data:** Dexie (IndexedDB) for structured data on both platforms. Media blobs go in IndexedDB/OPFS on web and Capacitor Filesystem on Android — media storage is one of the things behind the platform abstraction layer.
- **Offline-first:** the app must be fully functional with no network connection. The v2 server is a sync target, not a runtime dependency — child mode must never require network for content already downloaded.

### Data model (English names are the code/DB identifiers)

- **Group (گروه)** → contains Books.
- **Book (کتاب)** — name, description, cover photo, ordered list of page images. Page 1 is the rightmost; reading order is right-to-left.
- **Reading (خوانش)** — belongs to a Book; audio file + reader profile reference + sync points (one timestamp per page).
- **Reader profile (راوی)** — name + photo (e.g. بابا / مامان).
- **Family account (v2)** — one shared account per family (not per parent); all content belongs to the account, multiple devices attach to it.

All records: stable UUIDs, created/modified timestamps, and a soft-delete flag from day one — this is a deliberate v1 decision so v2 sync doesn't require a schema migration. Design any new table/store with these fields from the start.

### Modes

- **Child mode (حالت کودک)** — default on launch. Browse and playback only, no editing. Must not assume network access.
- **Parent mode (حالت والدین)** — full content management, gated behind BiometricPrompt (fingerprint → device PIN/pattern fallback) on Android, or an app-level PIN on web (no biometrics available in-browser).

### Sync-point / player model

Readings store one timestamp per page. The player auto-advances the displayed page image at each sync point; manual swipe (RTL direction) jumps audio to that page's timestamp. The in-app audio editor supports trim (start/end) with playback preview, and trimming the start must auto-shift existing sync points rather than leaving them stale.

### Phase 2 sync design (for when server work starts)

- Metadata sync (groups/books/readings/profiles/sync points): timestamp + soft-delete based, last-write-wins per record.
- Media sync is metadata-first with on-demand download: lightweight thumbnails/info sync everywhere; full audio/images download on open or explicit request. Every reading needs a visible downloaded/cloud state; storage-management UI removes downloaded media while keeping metadata.
- Auth is a single shared family account (not per-parent), email+password initially, but keyed by account ID with pluggable identity providers so other providers can be added without a redesign — never hard-code email as the identity key.
- Media access is via authenticated, expiring links (pre-signed URLs); nothing streams through the API server unauthenticated.

## Localization & RTL — non-negotiable constraints

- **All UI text is Persian, always** — this includes server-generated content in v2 (emails, sync error messages). English is used only for code/DB identifiers, never surfaced to users.
- **RTL everywhere:** `dir="rtl"` at the document root on both web and Android. Use logical CSS properties (`start`/`end`, `margin-inline-start`, etc.) — never hardcode `left`/`right`.
- **Mirroring rules:** directional icons (e.g. back/forward navigation arrows) mirror for RTL; media playback icons (play/pause) do not; seek bars fill right-to-left.
- **Digits:** UI displays Persian digits (۱۲۳) for anything user-facing (page counters, durations). Code and the database always store plain integers — conversion is a presentation-layer concern only.
- **Font:** Persian-first web font (e.g. Vazirmatn), and it must be verified at child-mode sizes (children are the primary readers of on-screen text in that mode).
- **Terminology:** the glossary in the UI document (referenced from the requirements doc, Section 9) is the single source of truth for Persian terms — don't invent new translations for existing concepts.
- **Book/page direction:** page 1 is rightmost; page order and swipe navigation follow RTL reading direction, independent of general layout RTL concerns.

## Suggested stack (non-binding, from requirements doc §10)

- Player/recording: `<audio>` element + sync-point logic; MediaRecorder for in-app recording; Web Audio API for trim, encoded via ffmpeg.wasm or WAV export.
- Capacitor plugins: biometric (BiometricPrompt), Share, Filesystem.
- Backup archives: fflate (or similar) bundling DB export + audio + images; archive-internal names/keys stay ASCII even though displayed content is Persian.
- Phase 2 server: Next.js (API routes/route handlers) or a small Node service, TypeScript end-to-end with shared types with the client; PostgreSQL; S3-compatible object storage with pre-signed URLs; auth via Auth.js or a small custom implementation.
- Hosting for Phase 2 is an open question (`Q-hosting` in the requirements doc) — sanctions/access issues make some providers (Firebase, some Google/AWS services) unreliable for users in Iran, so don't assume a particular cloud provider without checking that decision has been made.
