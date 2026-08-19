# Product Requirements — Storybook Audio App

This is the product contract for the spread-first release. For visual behavior and Persian copy,
see [design.md](./design.md).

## 1. Vision and scope

A parent turns a physical book into a private, narrated digital book. They photograph its pages,
correct and enhance the scans, record or import a familiar voice, review when each open spread
should appear, and explicitly publish it. A child then reads in a calm, landscape-only open-book
experience whose RTL page folds stay synchronized with that voice.

- Persian-first, fully RTL, installable web app for phones and tablets.
- Multiple isolated family, school, or organization workspaces; no public media URLs or sharing.
- PostgreSQL and private server media remain the source of truth.
- Published stories can be downloaded as revisioned, read-only offline packages. Playback progress
  made offline is reconciled only when it is still based on the same server checkpoint/layout.

## 2. Modes and access

- **Child mode (حالت کودک)** is the default and contains browse/play actions only.
- **Parent mode (حالت والدین)** manages groups, books, scans, narrators, readings, timing, and
  publication for editors, tenant administrators, and owners. Entry uses a one-digit arithmetic
  challenge as a child deterrent, not authentication. Viewers stay in the child/library surface.
- **Platform administration** at `/admin` manages tenant lifecycle, plans, quotas, users, sessions,
  invitations, audits, and explicit short-lived impersonation. Platform privilege alone never
  grants silent access to tenant content.
- A global database identity may belong to multiple tenants. A revocable, httpOnly session selects
  exactly one active tenant; switching it clears browser-private caches and reloads the app.
- Every domain/media request derives its tenant from the revalidated server session and applies
  role authorization. Only login, invitation/reset entry, install metadata, and health are public.

### 2.1 Tenant roles and lifecycle

- `VIEWER` reads and downloads published child stories.
- `EDITOR` also enters parent authoring and manages tenant content.
- `ADMIN` also manages ordinary tenant members, invitations, and tenant-scoped sessions.
- `OWNER` also controls ownership-sensitive tenant settings. The final active owner can never be
  removed, suspended, or demoted.
- Tenants are `ACTIVE`, `SUSPENDED`, or recoverably `ARCHIVED`. Suspended members can authenticate
  to see the reason but cannot read private content; archived tenants disappear from selection.
- Plans are administrative labels with explicit book/member/storage limits, not a hidden billing
  system. Concurrent writes reserve capacity transactionally; lowering a quota does not destroy
  existing data, but blocks new over-limit writes.
- Sensitive lifecycle, role, invite, reset, session, quota, and impersonation actions append a
  sanitized audit event. Token plaintext and credentials are never logged.

## 3. Canonical book model

- **Group (گروه):** ordered collection of books.
- **Book (کتاب):** name, description, cover, a fixed capture mode, ordered spreads, revisions, and
  draft/published state.
- **Capture mode:** selected when the book is created and locked after its first page.
  - `SINGLE_PAGE`: each photograph is one leaf. Ordered leaf slots pair as right then left.
  - `DOUBLE_SPREAD`: each photograph is one wide, open-book spread with a retained gutter recipe.
- **Spread (ورق / نمای دوصفحه‌ای):** the stable unit shown to a child and timed to narration.
  - Single-page spreads contain `RIGHT` and `LEFT` slots.
  - Double-spread books contain one `FULL` image, rendered as two coordinated halves for folding.
- **Page item:** an image or blank slot with a stable ID and an ordered spread side.
  - Parents may insert explicit alignment blanks only in single-page books.
  - An odd final leaf gets an automatic padding blank.
  - Blank-only spreads are invalid; blanks never require media or their own narration cue.
- **Reading (خوانش):** audio plus narrator and exactly one stable cue per spread when ready.
- **Reader profile (راوی):** narrator name and optional photo.
- **Playback progress:** stable reading/spread identity, audio position, layout revision, completion,
  and a legacy image ordinal during the compatibility window.

`layoutRevision` changes when spread composition/order changes. `contentRevision` changes for any
offline-relevant book mutation. Stable IDs—not array indexes—are the identity for cues/progress.

## 4. Parent authoring requirements

### 4.1 Create and compose a book

- Book creation asks for a name and a clear visual choice between single-page and double-spread
  capture. Existing books migrate to single-page mode.
- The book workspace shows a true 2:1 RTL spread preview, not an unrelated thumbnail grid.
- Parents can add more scans, reorder by drag/touch/keyboard controls, insert alignment blanks
  before or after a single leaf, delete, and reopen an image for non-destructive editing.
- Every structural write is serialized per book, validates an exact page permutation, and rejects
  stale revisions with a recoverable conflict message.

### 4.2 Scan studio

- Camera and multi-select gallery entry share a dedicated, resumable batch studio (up to 40 items).
- Live capture coaches for blur, exposure, glare, framing, and steadiness; manual capture is always
  available. Draft items survive accidental navigation/reload on that device.
- Each item supports automatic page-boundary detection, four accessible corner handles, 90°
  rotation, full-frame fallback, undo/redo, and—on wide books—an adjustable gutter guide.
- Enhancement offers original, automatic, color, clear-document, and adaptive B&W presets with an
  intensity slider and press-and-hold before/after comparison.
- Heavy perspective/enhancement work runs off the interaction path and has bounded dimensions,
  cancellation, object-URL cleanup, sequential batch processing, progress, retry, and duplicate
  warnings.
- Saving is non-destructive: retain a sanitized bounded original, processed JPEG, thumbnail,
  dimensions/checksum, and validated edit recipe. Re-edit replaces only renditions and keeps the
  page ID, position, and timing.
- The server validates decoded bytes and pixel limits rather than trusting filename/MIME metadata;
  file/DB replacement is staged and old media is deleted only after commit.

### 4.3 Narration and publishing

- Audio may be recorded with live spread tagging or imported.
- Parents can trim, normalize/gain-adjust, reduce background noise, preview, and edit one cue per
  spread. Trimming shifts cues relative to the new audio start.
- Complete, strictly increasing cues anchored at zero make a reading `READY`; incomplete work stays
  draft. Structural layout edits mark affected readings `NEEDS_REVIEW` and preserve orphaned cue
  suggestions for repair.
- A book is hidden from child mode until it has at least one spread and one ready reading timed for
  the current layout. The parent previews the canonical child renderer and explicitly publishes.

## 5. Child experience

- Every child route is landscape-only. The app requests `landscape-primary`; if the browser cannot
  lock it, portrait content is blocked by a rotate/fullscreen gate. Device rotation must never
  expose a compressed portrait child UI. Parent routes remain free to rotate for capture/editing.
- Browse only published groups/books/readings. Direct or stale URLs independently revalidate book
  publication, current layout, non-empty spreads, and an exact stable cue set.
- The book stage remains approximately 1.94:1 on supported phone/tablet viewports.
- Single-page books show the paired right/left leaves. Double-spread books split the processed wide
  image at its normalized gutter. A soft leaf folds over the facing leaf in both formats.
- Persian progression is RTL: advancing is a left-to-right physical drag. Edge buttons, keyboard,
  and reduced-motion static transitions provide equivalent operation.
- Audio advances at spread cues; a manual turn pauses, seeks to that spread's cue, and resumes only
  after the fold settles. Controls include play/pause, LTR seek bar, 10-second replay, speed, sleep
  timer, spread rail, wake lock, finish/replay, and clear audio/image failure recovery.
- Chrome auto-hides while playing and returns on pointer/focus interaction. Progress records stable
  spread identity and never resumes a stale layout.

## 6. Offline and concurrency

- Only a published book and its current `READY` readings are eligible for download.
- Book JSON, reading JSON, audio, cover, and non-blank page images stage under the same revision and
  are promoted atomically; partial packages never become playable.
- Old schema manifests are discarded, interrupted staging is cleaned, and shared media remains
  cached while any package references it. A server revision change invalidates the old package.
- Append/retry imports are idempotent per book/client item. Reorder accepts exactly the current set
  once. Mutations increment revisions and return enough state for clients to recover from `409`.
- Cache Storage, IndexedDB package manifests, temporary uploads, and media namespaces are tenant
  scoped. Switching tenant or starting/stopping impersonation purges private browser state and
  performs a full navigation; auth/admin responses are never runtime-cached.

## 7. Localization, accessibility, and privacy

- User-visible strings and errors are Persian; user-visible digits are Persian numerals.
- General layout is RTL. Directional navigation mirrors; play/pause and LTR audio timelines do not.
- Touch controls are at least 44–48 px, keyboard operation and visible focus are supported, dialogs
  trap/restore focus, live status is announced, and reduced motion removes nonessential folds.
- Fonts and processing dependencies ship locally for reliable use in Iran.
- EXIF/GPS is stripped before retained originals leave the device. Media stays behind authenticated
  endpoints and supports range requests required for audio seeking.

## 8. Out of scope

- Native Android/iOS binaries, public sharing, automated billing, outbound email delivery, child
  profiles, social features, OCR/text extraction, and cloud AI processing.
- Automatic curved-page dewarping is future work; this release provides perspective correction,
  gutter handling, local contrast/shadow cleanup, and manual controls.
