# Multi-tenancy and platform administration

This document is the production contract for the shared-database multi-tenant release. A tenant is
one family, school, or organization with an isolated story library. The platform control plane is
separate from tenant membership and never gains implicit access to a tenant's content.

## 1. Product decisions

- PostgreSQL remains the source of truth. Every tenant-owned row carries a non-null `tenantId`;
  direct object lookups always include both the authenticated tenant and the object identifier.
- Users are global identities and may belong to more than one tenant. A signed session has one
  active tenant at a time. Switching tenant performs a full navigation and clears private browser
  caches before loading the other workspace.
- Platform administrators are global users. They manage tenant lifecycle and security from
  `/admin`, but must start an explicit, short-lived, audited impersonation session before opening
  tenant content. Impersonation is always visible and cannot change credentials or platform roles.
- Existing production data is migrated into the deterministic `tenant_legacy` workspace. The
  existing owner password hash is retained and becomes the first user without changing any story,
  media path, recording, cue, or playback checkpoint.
- New media is stored below `tenants/{tenantId}/…`. Old unprefixed media remains readable only
  when both the active tenant is `tenant_legacy` and a database ownership lookup proves the path is
  referenced by that tenant.
- There is no hidden billing integration. Plans are administrative labels with explicit member,
  book, and storage quotas. A future payment provider can change plan/quota values without changing
  content ownership.
- Invitations and password resets are copyable one-time links because the product has no mail
  dependency. Only hashes are stored. The plaintext token is returned once, expires, and can be
  revoked.

## 2. Roles and capabilities

| Capability | Viewer | Editor | Tenant admin | Owner | Platform admin |
|---|---:|---:|---:|---:|---:|
| Read/play/download published stories | yes | yes | yes | yes | only while impersonating |
| Enter parent authoring workspace | no | yes | yes | yes | only while impersonating |
| Create/edit/delete tenant content | no | yes | yes | yes | only while impersonating |
| Invite, suspend, or change tenant members | no | no | yes | yes | yes |
| Change another owner / archive tenant | no | no | no | yes | yes |
| Change plans and hard quota overrides | no | no | no | no | yes |
| View platform-wide users, tenants, and audit | no | no | no | no | yes |
| Reset a global user's password | self only | self only | self only | self only | yes |

The API is authoritative; hiding a button is never the authorization boundary. The last active
owner cannot be suspended, removed, or demoted. A tenant administrator may revoke a member's
sessions for that tenant but cannot reset the global password of a user who may belong elsewhere.

## 3. Tenant lifecycle

- `ACTIVE`: normal reads and writes within quotas.
- `SUSPENDED`: sign-in remains possible so the reason can be shown, but tenant content and media
  are locked. Platform administrators can inspect metadata and reactivate the tenant.
- `ARCHIVED`: soft-deleted and hidden from ordinary tenant selection. Data and media are retained
  for recovery; restore is explicit and audited.

Lifecycle, quota, membership, invitation, reset, session revocation, and impersonation changes are
written to an append-only audit log with actor, effective user, tenant, outcome, target, request ID,
IP, user agent, and sanitized metadata. Passwords and token plaintext are never logged.

## 4. Session and tenant context

The httpOnly cookie contains a signed JWT with a server-side session ID, user ID, active tenant ID,
session version, and optional impersonating actor. A valid signature alone is insufficient. Every
privileged request reloads the session, user, tenant, and membership state from PostgreSQL so user
suspension, membership changes, tenant suspension, individual-session revocation, and revoke-all
take effect immediately.

Session cookies are `Secure` in production, `SameSite=Lax`, path `/`, and never exposed to client
JavaScript. Authentication errors do not reveal whether a username exists. Login attempts are
rate-limited. Passwords use the existing salted scrypt format and password changes revoke other
sessions.

## 5. Isolation boundaries

Isolation is enforced in layers:

1. Tenant context is derived only from the verified session, never from a client header or body.
2. Route guards enforce tenant status and role capability before work begins.
3. Every repository query binds `tenantId`, including reads by globally unique-looking IDs.
4. Tenant-qualified uniqueness and database foreign-key constraints prevent child rows from being
   attached to parents in another tenant.
5. Media reads validate the tenant namespace; legacy paths require an ownership query.
6. Query keys, IndexedDB manifests, Cache Storage, temporary uploads, and local progress are
   tenant-scoped. Auth/admin/audit/session responses are never service-worker cached.
7. Two-tenant integration tests attempt cross-tenant reads and writes for every resource family.

PostgreSQL row-security columns are present on all owned rows, leaving a direct path to a dedicated
non-owner runtime database role with forced RLS. The current Runflare database credential owns the
tables, so this release does not claim RLS as an effective boundary; explicit query scoping and
tenant-qualified database constraints are the enforced protections.

## 6. Administrator experience

The Persian RTL `/admin` control plane includes:

- an overview with active/suspended/archived tenants, users, books, readings, storage, plan mix,
  recent tenants, and recent security activity;
- a searchable, filterable, sortable, paginated tenant directory;
- tenant creation with plan, quota defaults, slug, internal notes, and a copy-once owner invite;
- tenant detail views for lifecycle, quotas, current usage, members, pending invites, sessions, and
  audit history;
- member role/status controls with last-owner protection, invitation revoke/reissue, tenant-scoped
  session revocation, and platform-only reset links;
- platform user search, suspension/reactivation, superadmin control, and revoke-all sessions;
- filtered audit history with outcome, action, actor, tenant, date range, and safe metadata details;
- explicit impersonation with a persistent warning banner and one-click exit.

Destructive and security-sensitive actions require a focused confirmation that names the target.
All list screens have loading, empty, error, retry, pagination, and keyboard-accessible states.

## 7. Migration and rollback

The migration is additive:

1. Create identity, tenant, membership, session, invitation, reset, audit, and usage tables.
2. Create `tenant_legacy` and backfill every existing domain row with that tenant ID.
3. Copy the existing `AccountCredential` hash into `user_legacy_owner` when present; otherwise the
   first valid `APP_USERNAME` / `APP_PASSWORD(_HASH)` login bootstraps it.
4. Add tenant-qualified indexes and consistency constraints only after the backfill audit reports no
   null or mismatched rows.
5. Keep `AccountCredential` and legacy media paths for one rollback-compatible release.

No migration renames or moves media files. Rollback can continue using the former tables and paths;
new tenant-prefixed media remains under the same persistent media root.

## 8. Required release tests

- Fresh PostgreSQL 18 migrate, seed, bootstrap login, and platform-admin login.
- Upgrade a populated 2.0 database and prove every row, cue, checkpoint, and media URL still works.
- Authorization matrix for unauthenticated, viewer, editor, admin, owner, suspended member,
  suspended tenant, platform admin, and impersonation.
- Cross-tenant guessed-ID tests for groups, books, spreads, pages, readers, readings, cues, progress,
  uploads, legacy media, and tenant-prefixed media.
- Quota races for concurrent book creation, invitations, direct uploads, chunked uploads, retries,
  replacement, rollback, and deletion.
- Invite and reset token expiry, hash-only storage, single use, revoke, wrong-user acceptance, and
  session revocation.
- Tenant switch cache purge plus offline denial after membership/tenant suspension.
- Admin lifecycle, filtering, member management, audit detail, and impersonation browser flows.
