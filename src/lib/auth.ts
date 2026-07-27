import { scryptSync, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "./db";

/**
 * Single-owner auth (requirements.md §2). One username/password authenticates the whole app.
 * Session = signed httpOnly cookie (HS256 via jose). Long-lived so a child never re-types it.
 * This IS the real security boundary (the parent-mode arithmetic gate is only a casual guard).
 */

export const SESSION_COOKIE = "sb_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year — "a child shouldn't have to type the password"

function sessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is not set or too short (need ≥32 chars).");
  }
  // Never boot a production instance with the shipped example secret.
  if (process.env.NODE_ENV === "production" && secret.includes("dev-insecure-secret")) {
    throw new Error("Refusing to start with the example SESSION_SECRET — set a real one.");
  }
  return new TextEncoder().encode(secret);
}

// --- Password hashing (scrypt) ---

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 32);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const derived = scryptSync(password, salt, expected.length);
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

/** Verify a password against the configured environment credential. */
export function verifyEnvironmentPassword(username: string, password: string): boolean {
  const expectedUser = process.env.APP_USERNAME || "parent";
  if (username !== expectedUser) return false;

  const hash = process.env.APP_PASSWORD_HASH;
  if (hash) return verifyPasswordHash(password, hash);

  const plain = process.env.APP_PASSWORD;
  if (plain) {
    // Constant-time-ish comparison for the plaintext convenience path.
    const a = createHash("sha256").update(password).digest();
    const b = createHash("sha256").update(plain).digest();
    return timingSafeEqual(a, b);
  }
  return false;
}

/**
 * Resolve the owner credential from PostgreSQL. A clean database deliberately falls back to the
 * environment value so APP_PASSWORD remains a safe bootstrap credential.
 */
export async function verifyCredentialsAsync(username: string, password: string): Promise<boolean> {
  const expectedUser = process.env.APP_USERNAME || "parent";
  if (username !== expectedUser) return false;

  const stored = await prisma.accountCredential.findUnique({ where: { id: "owner" } });
  if (stored) return verifyPasswordHash(password, stored.passwordHash);
  return verifyEnvironmentPassword(username, password);
}

/** Persist a new scrypt password hash after verifying the current credential. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<boolean> {
  const username = process.env.APP_USERNAME || "parent";
  if (!(await verifyCredentialsAsync(username, currentPassword))) return false;

  await prisma.accountCredential.upsert({
    where: { id: "owner" },
    create: { id: "owner", passwordHash: hashPassword(newPassword) },
    update: { passwordHash: hashPassword(newPassword) },
  });
  return true;
}

// --- Session token ---

export async function createSessionToken(username: string): Promise<string> {
  return new SignJWT({ sub: username })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SEC}s`)
    .sign(sessionSecret());
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    await jwtVerify(token, sessionSecret(), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
  maxAge: SESSION_MAX_AGE_SEC,
};

/** Server-side guard for route handlers / server components. */
export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}
