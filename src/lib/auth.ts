import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import type { AuthUser } from './types';

const SESSION_COOKIE_NAME = 'monograph_session';

declare global {
  var _monographSessionSecret: string | undefined;
  var _authSuspendedColEnsured: boolean | undefined;
}

function getSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!global._monographSessionSecret) {
    global._monographSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._monographSessionSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

interface SignedTokenPayload {
  userId: number;
  purpose: 'session' | 'mfa';
  exp: number;
}

function signPayload(payload: SignedTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function createSessionToken(userId: number): string {
  return signPayload({
    userId,
    purpose: 'session',
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
}

export function createMfaChallengeToken(userId: number): string {
  return signPayload({
    userId,
    purpose: 'mfa',
    exp: Date.now() + 5 * 60 * 1000,
  });
}

export function verifySignedToken(
  token: string,
  expectedPurpose: 'session' | 'mfa'
): SignedTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as SignedTokenPayload;
    if (payload.purpose !== expectedPurpose || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: 0,
  });
}

export function getAdminEmail(): string {
  const configured = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return configured || 'devnaxrul@gmail.com';
}

export function isAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === getAdminEmail();
}

export function serializeAuthUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    username: row.username || '',
    email: row.email,
    displayName: row.displayName,
    photoUrl: row.photoUrl,
    bannerUrl: row.bannerUrl,
    bio: row.bio,
    skills: Array.isArray(row.skills) ? row.skills : [],
    websiteUrl: row.websiteUrl,
    twitterUrl: row.twitterUrl,
    githubUrl: row.githubUrl,
    linkedinUrl: row.linkedinUrl,
    authProvider: row.authProvider === 'google' ? 'google' : 'email',
    emailVerified: row.emailVerified,
    mfaEnabled: row.mfaEnabled,
    pushNotificationsEnabled: row.pushNotificationsEnabled,
    isAdmin: isAdminEmail(row.email),
    isSuspended: Boolean(row.isSuspended),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getAuthUserFromRequest(
  request?: NextRequest
): Promise<AuthUser | null> {
  let token: string | undefined;

  if (request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token) return null;
  const verified = verifySignedToken(token, 'session');
  if (!verified) return null;

  try {
    if (!global._authSuspendedColEnsured) {
      await db.execute(
        sql`ALTER TABLE users
          ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS username text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb;`
      );
      global._authSuspendedColEnsured = true;
    }
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.id, verified.userId))
      .limit(1);
    if (!row) return null;
    if (row.isSuspended && !isAdminEmail(row.email)) {
      return null;
    }
    return serializeAuthUser(row);
  } catch (error) {
    console.error('Auth user lookup failed:', error);
    return null;
  }
}

export function assertCsrfProtection(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return true;
  }
  const requestedWith = request.headers.get('x-requested-with');
  if (requestedWith === 'XMLHttpRequest') {
    return true;
  }
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}
