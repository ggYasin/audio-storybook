import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { MembershipRole } from "@prisma/client";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./db";

export const SESSION_COOKIE = "sb_session";
export const LEGACY_TENANT_ID = "tenant_legacy";
export const LEGACY_USER_ID = "user_legacy_owner";

const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;
const IMPERSONATION_MAX_AGE_SEC = 60 * 15;
const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000;
const DUMMY_PASSWORD_HASH =
  "scrypt:00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000";

export class TenantAuthorizationError extends Error {
  readonly status = 403;

  constructor(readonly safeMessage = "اجازهٔ انجام این کار را ندارید.") {
    super(safeMessage);
    this.name = "TenantAuthorizationError";
  }
}

function sessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is not set or too short (need ≥32 chars).");
  }
  if (process.env.NODE_ENV === "production" && secret.includes("dev-insecure-secret")) {
    throw new Error("Refusing to start with the example SESSION_SECRET — set a real one.");
  }
  return new TextEncoder().encode(secret);
}

export function normalizeUsername(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 32);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    if (salt.length === 0 || expected.length === 0) return false;
    const derived = scryptSync(password, salt, expected.length);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safePlaintextEqual(actual: string, expected: string): boolean {
  const a = createHash("sha256").update(actual).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Compatibility verifier for the environment bootstrap credential. */
export function verifyEnvironmentPassword(username: string, password: string): boolean {
  const expectedUser = process.env.APP_USERNAME || "parent";
  if (normalizeUsername(username) !== normalizeUsername(expectedUser)) return false;
  const hash = process.env.APP_PASSWORD_HASH;
  if (hash) return verifyPasswordHash(password, hash);
  return Boolean(process.env.APP_PASSWORD && safePlaintextEqual(password, process.env.APP_PASSWORD));
}

function verifySuperAdminEnvironmentPassword(username: string, password: string): boolean {
  const configuredUsername = process.env.SUPERADMIN_USERNAME;
  if (!configuredUsername) return false;
  if (normalizeUsername(username) !== normalizeUsername(configuredUsername)) return false;
  const hash = process.env.SUPERADMIN_PASSWORD_HASH;
  if (hash) return verifyPasswordHash(password, hash);
  return Boolean(
    process.env.SUPERADMIN_PASSWORD &&
      safePlaintextEqual(password, process.env.SUPERADMIN_PASSWORD),
  );
}

async function ensureLegacyTenant(): Promise<void> {
  await prisma.tenant.upsert({
    where: { id: LEGACY_TENANT_ID },
    create: {
      id: LEGACY_TENANT_ID,
      slug: "legacy-family",
      name: "کتابخانهٔ خانوادگی",
      plan: "PREMIUM",
      maxMembers: 10,
      maxBooks: 1000,
      maxStorageBytes: 10n * 1024n * 1024n * 1024n,
    },
    update: {},
  });
}

export type AuthenticatedIdentity = {
  id: string;
  username: string;
  displayName: string;
  isSuperAdmin: boolean;
  sessionVersion: number;
};

/** Authenticate a stable database user, bootstrapping only explicitly configured credentials. */
export async function authenticateUser(
  username: string,
  password: string,
): Promise<AuthenticatedIdentity | null> {
  const normalizedUsername = normalizeUsername(username);
  let user = await prisma.user.findUnique({ where: { normalizedUsername } });

  const isLegacyBootstrap = verifyEnvironmentPassword(username, password);
  const isSuperAdminBootstrap = verifySuperAdminEnvironmentPassword(username, password);
  let canCreateLegacyIdentity = false;

  // The migration cannot read APP_USERNAME. Before its first login, safely rename the deterministic
  // compatibility identity instead of creating a second owner with a different id. A migrated DB
  // hash is authoritative over APP_PASSWORD: never rename anything unless that hash verifies.
  if (!user && normalizeUsername(process.env.APP_USERNAME || "parent") === normalizedUsername) {
    const legacy = await prisma.user.findUnique({ where: { id: LEGACY_USER_ID } });
    const credentialMatches = Boolean(
      legacy &&
        !legacy.deletedAt &&
        legacy.status === "ACTIVE" &&
        (legacy.passwordHash === "environment:bootstrap"
          ? isLegacyBootstrap
          : verifyPasswordHash(password, legacy.passwordHash)),
    );
    if (credentialMatches && legacy) {
      user = await prisma.user.update({
        where: { id: legacy.id },
        data: {
          username: username.trim(),
          normalizedUsername,
          passwordHash:
            legacy.passwordHash === "environment:bootstrap"
              ? hashPassword(password)
              : legacy.passwordHash,
        },
      });
    } else if (!legacy && isLegacyBootstrap) {
      canCreateLegacyIdentity = true;
    }
  }

  if (!user && (canCreateLegacyIdentity || isSuperAdminBootstrap)) {
    await ensureLegacyTenant();
    user = await prisma.user.create({
      data: {
        id: canCreateLegacyIdentity ? LEGACY_USER_ID : randomUUID(),
        username: username.trim(),
        normalizedUsername,
        displayName: username.trim(),
        passwordHash: hashPassword(password),
        isSuperAdmin: isSuperAdminBootstrap || !process.env.SUPERADMIN_USERNAME,
        memberships: canCreateLegacyIdentity
          ? {
              create: {
                id: "membership_legacy_owner",
                tenantId: LEGACY_TENANT_ID,
                role: "OWNER",
              },
            }
          : undefined,
      },
    });
  }

  if (!user || user.deletedAt || user.status !== "ACTIVE") {
    // Equalize the dominant password-hash work factor for unknown and suspended identities.
    verifyPasswordHash(password, DUMMY_PASSWORD_HASH);
    return null;
  }
  const passwordMatches =
    verifyPasswordHash(password, user.passwordHash) ||
    (user.passwordHash === "environment:bootstrap" &&
      (isLegacyBootstrap || isSuperAdminBootstrap));
  if (!passwordMatches) return null;

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      ...(user.passwordHash === "environment:bootstrap"
        ? { passwordHash: hashPassword(password), passwordChangedAt: new Date() }
        : {}),
      ...(isSuperAdminBootstrap ? { isSuperAdmin: true } : {}),
    },
  });
  return {
    id: updated.id,
    username: updated.username,
    displayName: updated.displayName,
    isSuperAdmin: updated.isSuperAdmin,
    sessionVersion: updated.sessionVersion,
  };
}

/** Kept for compatibility with existing callers; new login code should use authenticateUser. */
export async function verifyCredentialsAsync(username: string, password: string): Promise<boolean> {
  return Boolean(await authenticateUser(username, password));
}

export type SessionContext = {
  sessionId: string;
  userId: string;
  actorUserId: string | null;
  username: string;
  displayName: string;
  isSuperAdmin: boolean;
  activeTenantId: string | null;
  tenantSlug: string | null;
  tenantName: string | null;
  tenantStatus: "ACTIVE" | "SUSPENDED" | "ARCHIVED" | null;
  tenantPlan: "FREE" | "STANDARD" | "PREMIUM" | "ENTERPRISE" | null;
  role: MembershipRole | null;
  expiresAt: Date;
};

export type TenantSessionContext = SessionContext & {
  activeTenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantStatus: "ACTIVE";
  tenantPlan: "FREE" | "STANDARD" | "PREMIUM" | "ENTERPRISE";
  role: MembershipRole;
};

type SessionClaims = {
  sub: string;
  sid: string;
  tid?: string;
  sv: number;
  actorUid?: string;
};

async function signSessionClaims(claims: SessionClaims, maxAgeSec: number): Promise<string> {
  return new SignJWT({
    sid: claims.sid,
    tid: claims.tid,
    sv: claims.sv,
    actorUid: claims.actorUid,
  })
    .setSubject(claims.sub)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSec}s`)
    .sign(sessionSecret());
}

export type SessionRequestMetadata = { ipAddress?: string | null; userAgent?: string | null };

export async function createUserSession(
  userId: string,
  activeTenantId: string | null,
  metadata: SessionRequestMetadata = {},
  options: { actorUserId?: string | null; maxAgeSec?: number } = {},
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const maxAgeSec = options.maxAgeSec ?? SESSION_MAX_AGE_SEC;
  const expiresAt = new Date(Date.now() + maxAgeSec * 1000);
  const sessionId = randomUUID();
  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId,
      activeTenantId: activeTenantId || undefined,
      actorUserId: options.actorUserId || null,
      sessionVersion: user.sessionVersion,
      expiresAt,
      ipAddress: metadata.ipAddress?.slice(0, 128) || null,
      userAgent: metadata.userAgent?.slice(0, 500) || null,
    },
  });
  return {
    sessionId,
    expiresAt,
    token: await signSessionClaims(
      {
        sub: userId,
        sid: sessionId,
        tid: activeTenantId || undefined,
        sv: user.sessionVersion,
        actorUid: options.actorUserId || undefined,
      },
      maxAgeSec,
    ),
  };
}

/** Compatibility helper: resolve a username and create a database-backed session. */
export async function createSessionToken(username: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { normalizedUsername: normalizeUsername(username) },
    include: {
      memberships: {
        where: { status: "ACTIVE", tenant: { status: "ACTIVE" } },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });
  return (await createUserSession(user.id, user.memberships[0]?.tenantId || null)).token;
}

async function decodeSessionToken(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const verified = await jwtVerify(token, sessionSecret(), { algorithms: ["HS256"] });
    const { payload } = verified;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.sid !== "string" ||
      typeof payload.sv !== "number"
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      sid: payload.sid,
      tid: typeof payload.tid === "string" ? payload.tid : undefined,
      sv: payload.sv,
      actorUid: typeof payload.actorUid === "string" ? payload.actorUid : undefined,
    };
  } catch {
    return null;
  }
}

export async function getSessionContextFromToken(
  token: string | undefined,
): Promise<SessionContext | null> {
  const claims = await decodeSessionToken(token);
  if (!claims) return null;
  const now = new Date();
  const session = await prisma.authSession.findUnique({
    where: { id: claims.sid },
    include: {
      user: true,
      actorUser: true,
      activeTenant: true,
    },
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= now ||
    session.userId !== claims.sub ||
    session.sessionVersion !== claims.sv ||
    session.user.sessionVersion !== claims.sv ||
    session.user.status !== "ACTIVE" ||
    session.user.deletedAt ||
    (session.actorUserId || undefined) !== claims.actorUid ||
    (session.activeTenantId || undefined) !== claims.tid
  ) {
    return null;
  }
  if (
    session.actorUserId &&
    (!session.actorUser ||
      session.actorUser.status !== "ACTIVE" ||
      session.actorUser.deletedAt ||
      !session.actorUser.isSuperAdmin)
  ) {
    return null;
  }

  let role: MembershipRole | null = null;
  if (session.activeTenantId) {
    if (!session.activeTenant) return null;
    if (session.actorUser?.isSuperAdmin) {
      role = "OWNER";
    } else {
      const membership = await prisma.tenantMembership.findUnique({
        where: {
          tenantId_userId: { tenantId: session.activeTenantId, userId: session.userId },
        },
      });
      if (!membership || membership.status !== "ACTIVE") return null;
      role = membership.role;
    }
  }

  if (now.getTime() - session.lastSeenAt.getTime() >= LAST_SEEN_WRITE_INTERVAL_MS) {
    void prisma.authSession
      .updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastSeenAt: now },
      })
      .catch(() => undefined);
  }

  return {
    sessionId: session.id,
    userId: session.user.id,
    actorUserId: session.actorUserId,
    username: session.user.username,
    displayName: session.user.displayName,
    isSuperAdmin: session.user.isSuperAdmin || Boolean(session.actorUser?.isSuperAdmin),
    activeTenantId: session.activeTenantId,
    tenantSlug: session.activeTenant?.slug || null,
    tenantName: session.activeTenant?.name || null,
    tenantStatus: session.activeTenant?.status || null,
    tenantPlan: session.activeTenant?.plan || null,
    role,
    expiresAt: session.expiresAt,
  };
}

export async function getSessionContext(): Promise<SessionContext | null> {
  const store = await cookies();
  return getSessionContextFromToken(store.get(SESSION_COOKIE)?.value);
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  return Boolean(await getSessionContextFromToken(token));
}

export async function isAuthenticated(): Promise<boolean> {
  return Boolean(await getSessionContext());
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
  maxAge: SESSION_MAX_AGE_SEC,
};

export const impersonationCookieOptions = {
  ...sessionCookieOptions,
  maxAge: IMPERSONATION_MAX_AGE_SEC,
};

const ROLE_WEIGHT: Record<MembershipRole, number> = {
  VIEWER: 0,
  EDITOR: 1,
  ADMIN: 2,
  OWNER: 3,
};

export function hasTenantRole(
  context: Pick<SessionContext, "role">,
  minimum: MembershipRole,
): boolean {
  return Boolean(context.role && ROLE_WEIGHT[context.role] >= ROLE_WEIGHT[minimum]);
}

export function requireTenantRole(
  context: Pick<SessionContext, "role">,
  minimum: MembershipRole,
): void {
  if (!hasTenantRole(context, minimum)) {
    throw new TenantAuthorizationError();
  }
}

export function tenantWhere<T extends Record<string, unknown>>(
  context: TenantSessionContext,
  extra?: T,
): T & { tenantId: string } {
  return { ...(extra || ({} as T)), tenantId: context.activeTenantId };
}

export async function requireTenantContext(): Promise<
  | { context: TenantSessionContext; response: null }
  | { context: null; response: NextResponse }
> {
  const context = await getSessionContext();
  if (!context) {
    return {
      context: null,
      response: NextResponse.json({ error: "برای دسترسی باید وارد شوید." }, { status: 401 }),
    };
  }
  if (
    !context.activeTenantId ||
    !context.tenantSlug ||
    !context.tenantName ||
    !context.tenantStatus ||
    !context.tenantPlan ||
    !context.role
  ) {
    return {
      context: null,
      response: NextResponse.json({ error: "ابتدا یک فضای کاری انتخاب کنید." }, { status: 409 }),
    };
  }
  if (context.tenantStatus !== "ACTIVE") {
    return {
      context: null,
      response: NextResponse.json({ error: "این فضای کاری فعال نیست." }, { status: 423 }),
    };
  }
  return { context: context as TenantSessionContext, response: null };
}

export function sessionCapabilities(context: SessionContext) {
  const impersonating = Boolean(context.actorUserId);
  return {
    platformAdmin: context.isSuperAdmin && !impersonating,
    manageTenant: !impersonating && hasTenantRole(context, "ADMIN"),
    manageMembers: !impersonating && hasTenantRole(context, "ADMIN"),
    editContent: hasTenantRole(context, "EDITOR"),
    viewContent: Boolean(context.role),
    switchTenant: !impersonating,
    changePassword: !impersonating,
    impersonating,
  };
}

export function requestMetadata(request: Request): SessionRequestMetadata {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ipAddress: forwarded || request.headers.get("x-real-ip"),
    userAgent: request.headers.get("user-agent"),
  };
}

/** Password changes are global, so only the user themself (never an impersonator) may use this. */
export async function changePasswordForUser(
  context: SessionContext,
  currentPassword: string,
  newPassword: string,
): Promise<boolean> {
  if (context.actorUserId) return false;
  const user = await prisma.user.findUnique({ where: { id: context.userId } });
  if (!user || !verifyPasswordHash(currentPassword, user.passwordHash)) return false;
  const passwordHash = hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    });
    await tx.authSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (user.id === LEGACY_USER_ID) {
      await tx.accountCredential.upsert({
        where: { id: "owner" },
        create: { id: "owner", passwordHash },
        update: { passwordHash },
      });
    }
  });
  return true;
}

/** Legacy signature retained while Settings moves to its session-bound equivalent. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<boolean> {
  const context = await getSessionContext();
  if (!context) return false;
  return changePasswordForUser(context, currentPassword, newPassword);
}
