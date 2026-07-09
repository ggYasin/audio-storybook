# Storybook Audio App — Requirements v3

## 1. Overview
An app where parents record themselves reading books. The child plays recordings back in a simple, kid-friendly interface while book page images turn in sync with the audio.

Built as a **single web codebase** (React + TypeScript) that ships as both a **web app** and an **Android app** (via Capacitor). **The entire UI is in Persian (Farsi) and fully right-to-left (RTL).** English is used only for code and database identifiers — see Section 9 and the terminology glossary in the UI document.

Delivery is phased:
- **Phase 1 (v1):** fully offline, local-only app with file-based backup/restore.
- **Phase 2 (v2):** server-backed accounts and cloud sync across devices.

## 2. Modes
- **Child mode / حالت کودک (default):** Browse and listen only. No editing capabilities.
- **Parent mode / حالت والدین:** Full content management.
  - Android: BiometricPrompt — fingerprint first, device credential (PIN/pattern) fallback.
  - Web: app-level PIN (no biometrics on the open web).

## 3. Data Model
English names are the **code/DB identifiers**; the Persian term in parentheses is the UI label.

- **Group (گروه)** — name. Contains books.
- **Book (کتاب)** — name, description, cover photo, ordered list of page images.
- **Reading (خوانش)** — audio file, reader profile reference, and sync points (one timestamp per page). Belongs to a book. Displayed as «با صدای …».
- **Reader profile (راوی)** — name, photo (e.g., بابا / مامان).
- **Family account (v2)** — one shared account per family: email, password credential (with room for additional identity providers later), attached devices. All content belongs to the family account.

All records have stable IDs (UUIDs) and created/modified timestamps, plus a soft-delete flag from day one — this is what makes v2 sync possible without a schema migration. Text fields fully support Persian/Unicode.

## 4. Parent Mode
### Content management
- Create, edit, and delete groups, books, readings, and reader profiles (Persian confirmation dialogs before deleting).
- Books: name/description, cover photo from gallery or camera, page images from gallery or camera, reorder pages. Page order follows Persian book direction: page 1 is the rightmost; reading progresses right-to-left.
- Reader profiles managed in a separate menu: name + photo.

### Adding a reading
- Select the reader profile («راوی»).
- Audio source: record in-app (MediaRecorder), or import an audio file.
- **Simple audio editor:** trim by setting start/end points, with playback preview. Works on recordings and imported files. Trimming the start auto-shifts existing sync points.
- Page-turn timestamps, two ways (both supported):
  1. **Live tagging while recording:** parent taps «صفحهٔ بعد» as they read.
  2. **Timestamp editor afterwards:** scrub audio and assign a timestamp per page (for imported audio or fixing recordings).

## 5. Child Mode
- Browse groups → book → reading (shown with reader photo, «با صدای بابا»).
- Playback shows the current page image, auto-advancing at sync points.
- Manual page swipe follows RTL book direction; swiping to a page jumps audio to that page's sync point.
- Controls: play/pause, seek bar, replay, playback speed — laid out RTL (Section 9).

## 6. Architecture & Platforms
- **Client:** Vite + React + TypeScript SPA. Same bundle runs in the browser and inside the Capacitor Android shell.
- **Platform abstraction layer:** platform-specific capabilities (biometric auth, file storage, share sheet, audio trim/export) sit behind small interfaces with a web implementation and a Capacitor implementation. Everything else — UI, data model, player, sync logic — is shared.
- **Local data:** IndexedDB (via Dexie) for structured data on both platforms; media blobs in IndexedDB/OPFS on web, Capacitor Filesystem on Android.
- **Offline-first:** the app is fully functional with no connection; the server (v2) is a sync target, not a dependency. Child mode never requires network for already-downloaded content.

## 7. Storage & Backup (Phase 1)
- All data stored locally on the device.
- **Backup (پشتیبان‌گیری):** export a single archive (DB export + audio + images) — system share sheet on Android, file download on web. **Restore (بازیابی)** imports that archive. Archive-internal names/keys stay ASCII.
- Backup/restore remains in v2 as an offline safety net independent of the cloud.

## 8. Server & Cloud (Phase 2)
### Goals
- One family library available on all devices (parents' phones, child's tablet, web browser).
- Content added on any device syncs to the others.
- Server-side copy doubles as an off-device backup.

### Functional requirements
- **Accounts & auth:** **one shared family account** — a single set of credentials used by the whole family; all devices attach to it. **Email + password** sign-in, built so additional methods (Google, phone/SMS) can be added later: the auth layer keys users by account ID with pluggable identity providers, not by hard-coding email as the identity. Includes password reset via email (Persian emails). The child device signs in once and stays signed in.
- **Sync engine:**
  - Metadata sync (groups, books, readings, profiles, sync points) via timestamps + soft deletes; conflict resolution: last-write-wins per record, which is adequate for a family-scale app.
  - **Media sync is metadata-first with on-demand download:** the full library (covers as lightweight thumbnails, book/reading info) is visible on every device; audio and full-size page images download when a reading is opened or explicitly downloaded. UI shows a clear downloaded/cloud state per reading, a per-book "download all" action, and a storage-management view to remove downloaded media (metadata stays). Child mode plays downloaded content fully offline; opening a non-downloaded reading requires network and shows a Persian progress state.
  - Background/opportunistic sync with a visible manual "sync now" and clear per-item status in parent mode.
- **Security & privacy:** this is recordings of parents' voices and photos of a family's books — all media is private per family, accessed via authenticated, expiring links; encrypted in transit; no public sharing in this phase.
- **Account lifecycle:** device sign-out, remove a device from the family, delete account (removes server data; local copies remain).

### Server stack (suggested — plays to a Next.js developer's strengths)
- **API/backend:** Next.js (API routes / route handlers) or a small Node service — TypeScript end to end, sharing types with the client.
- **Database:** PostgreSQL.
- **Media storage:** S3-compatible object storage, uploads/downloads via pre-signed URLs so media never streams through the API server.
- **Hosting:** depends on where the users are — **open question, see Q-hosting note**. Sanctions/access issues make some providers (Firebase, some Google/AWS services) unreliable for users in Iran; alternatives are EU-based or Iranian hosts, or a self-managed VPS with an S3-compatible store (e.g., MinIO).

### Open questions (to finalize)
- **Q-hosting:** primary user location (esp. Iran vs. abroad) → determines hosting/provider choices.

## 9. Localization & RTL Requirements
- **Language:** Persian only in v1/v2. All strings in resource files (default locale `fa`) so more languages can come later. Applies to web and Android equally (`dir="rtl"` at the document root).
- **Layout direction:** RTL everywhere — navigation, lists, grids, dialogs, drag-to-reorder. Use logical CSS properties (start/end), never left/right.
- **Mirroring rules:** directional icons mirror; media playback icons don't; seek bars fill right-to-left.
- **Digits:** UI shows Persian digits «۱۲۳» (page counter «۳ از ۱۲», durations «۴:۳۵»). Code/DB stores plain integers.
- **Typography:** Persian-first web font (e.g., Vazirmatn), verified at child-mode sizes.
- **Terminology:** the glossary in the UI document is the single source of truth. English never appears in the UI — including server-generated messages (emails/SMS, sync errors), which must also be Persian.

## 10. Tech Stack Summary (non-binding)
**Client (shared web + Android):**
- Vite + React + TypeScript, RTL-first CSS, Vazirmatn font
- Dexie (IndexedDB); Capacitor Filesystem for media on Android
- `<audio>` element + sync-point logic for the player; MediaRecorder for recording
- Web Audio API for trim (encode via ffmpeg.wasm or WAV export)
- Capacitor: biometric plugin (BiometricPrompt), Share, Filesystem
- fflate (or similar) for backup archives

**Server (Phase 2):**
- Next.js / Node + TypeScript API, PostgreSQL, S3-compatible object storage with pre-signed URLs
- Auth: email + password (e.g., Auth.js or a small custom implementation) with a provider-extensible design; hosting per Q-hosting decision

## 11. Ideas for Later (out of scope)
- Sleep timer and auto-play next reading
- Multiple child profiles / favorites
- Sharing readings between families (e.g., grandparents' account)
- Additional languages
