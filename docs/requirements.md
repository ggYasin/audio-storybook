# Product Requirements — Storybook Audio App

This document describes **what** the app must do for its users: the domain, the user-facing behavior, and the constraints that come from the product itself. It intentionally avoids naming specific technologies (which framework, database, or libraries to use are deliberately left out). For **how it looks** (screens, layout, palette, Persian glossary), see [design.md](./design.md).

## 1. Vision

Parents record themselves reading books aloud. Children play those recordings back in a simple, kid-friendly interface, with the book's page images turning in sync with the audio.

The entire product is Persian-first: **the UI is entirely in Persian (Farsi) and fully right-to-left.** English is used only for internal code/database identifiers — it must never surface to a user (see [Section 6](#6-localization--rtl-requirements)).

Scope of this MVP:

- **A mobile-focused web app** — it runs in the browser and is laid out for phones. There is no native Android/iOS app.
- **Single-user, not multi-tenant** — the app has exactly one owner. A username/password you set authenticates the app; every piece of content in the system belongs to that one owner. There are no family accounts, no per-user sharing, no device management.
- **Server-backed, server is the source of truth** — all records and all media (audio, images) live on the server. The client is a thin web app; it does not permanently store data in the browser, so the app behaves the same from whatever device or browser you open it on. There is no offline mode, no background sync, and no on-device caching layer to manage.

## 2. User Roles / Modes

### App authentication
Using the app requires signing in with a **single username/password that the owner sets**. This authenticates the client to the server; a signed-in device stays signed in for normal use (a child shouldn't have to type the password to listen). Because the app is single-user, this is the only account — there is no sign-up, no account switching, and all content belongs to it.

### Child mode (حالت کودک) — default
Browse and listen only. No editing or destructive actions are reachable from this mode.

### Parent mode (حالت والدین)
Full content management (create/edit/delete groups, books, readings, reader profiles). Switching from child mode into parent mode is gated by a **simple arithmetic challenge** — a one-digit + one-digit sum (e.g. «۳ + ۵ = ؟») that the parent answers. This is a lightweight guard so a child can't casually tap into content-management actions; it is not a security boundary (the real access control is the app sign-in above).

## 3. Domain Model

Entities are named in English (these names are also the code/DB identifiers); the Persian term in parentheses is the user-facing label.

- **Group (گروه)** — a named collection of books.
- **Book (کتاب)** — name, description, cover photo, and an ordered list of page images. Page order follows Persian book direction: page 1 is the rightmost page, and reading progresses right-to-left.
- **Reading (خوانش)** — belongs to a book; an audio recording, a reference to the reader profile who performed it, and a set of sync points (one timestamp per page). Displayed to users as «با صدای …» (e.g. "با صدای بابا").
- **Reader profile (راوی)** — name and photo (e.g. بابا / مامان) identifying who is reading in a given recording.

**Business rule — record lifecycle:** every entity must carry a stable identity and creation/modification timestamps. Deletion should be non-destructive (soft delete) so an accidental removal can be recovered. Text fields must fully support Persian/Unicode content.

## 4. Functional Requirements

### 4.1 Content management (parent mode)
- Create, edit, and delete groups, books, readings, and reader profiles. Deletion requires a Persian-language confirmation dialog.
- Books: edit name/description; set a cover photo from the gallery or camera; add page images from the gallery or camera; reorder pages (respecting RTL page order, [Section 3](#3-domain-model)).
- Reader profiles are managed from their own menu: name + photo.

### 4.2 Adding a reading
- Select which reader profile («راوی») the recording belongs to.
- Provide the audio either by recording in-app or importing an existing audio file.
- **Audio trimming:** the parent must be able to set a start and end point with a playback preview, on either a fresh recording or an imported file. Trimming the start of the audio must automatically shift any already-set sync points so they stay correct relative to the new start.
- **Page-turn timestamps ("sync points"):** must be settable two ways, and both must be supported:
  1. **Live tagging while recording** — the parent taps a "next page" control as they read aloud.
  2. **Timestamp editing afterwards** — the parent scrubs the audio and assigns a timestamp to each page. This is required for imported audio, and also useful for correcting a live-tagged recording.

### 4.3 Playback (child mode)
- Browse: groups → book → reading, with readings shown alongside the reader's photo and name (e.g. «با صدای بابا»).
- During playback, the current page image is shown and auto-advances at each sync point.
- Manual page swiping follows RTL book direction; swiping to a page must jump audio playback to that page's sync point.
- Player controls: play/pause, seek bar, replay, playback speed — laid out for RTL (see [Section 6](#6-localization--rtl-requirements)).

## 5. Data ownership & privacy

This system stores recordings of a parent's voice and photos from a family's books. Because the app is single-user and server-backed, all content belongs to the one owner and must be reachable only after authentication — never publicly accessible without signing in.

## 6. Localization & RTL Requirements

- **Language:** Persian only, for the foreseeable future, but the product must be built so more languages could be added later rather than assuming Persian is the only possible locale.
- **No English ever reaches the user** — this includes any server-generated content (e.g. sign-in / error messages), which must also be Persian.
- **Layout direction:** the entire UI is right-to-left — navigation, lists, grids, dialogs, and drag-to-reorder interactions all included.
- **Mirroring rules:** directional icons (e.g. back/forward, chevrons) must mirror for RTL. Media playback icons (play/pause) must **not** mirror. Seek bars fill right-to-left.
- **Digits:** anything user-facing shows Persian digits, e.g. a page counter reads «۳ از ۱۲» and a duration reads «۴:۳۵».
- **Typography:** the Persian font must remain legible at the larger sizes used in child mode specifically — this needs to be checked, not assumed from adult-mode testing.
- **Terminology:** a single glossary is the source of truth for every Persian term used in the UI; features must not invent alternate translations for concepts the glossary already covers. That glossary lives in [design.md §7](./design.md#7-persian-terminology-glossary-source-of-truth).
- **Book/page direction:** independent of general RTL layout, page 1 of a book is always the rightmost page, with reading progressing right-to-left (see [Section 3](#3-domain-model)).

## 7. Out of scope / backlog (not currently planned)
- Native Android/iOS apps (web only for now).
- Multi-user / family accounts, cross-device sync, offline playback, and on-device caching.
- File-based backup/restore (server is the durable copy for now).
- Sleep timer and auto-play of the next reading.
- Multiple child profiles / favorites.
- Additional languages beyond Persian.

## 8. Resolved questions
- **Primary user geography: Iran** (decided). This is a product constraint: the app's users are in Iran, so anything the app depends on must be reachable from there and all text/assets are Persian-first.
