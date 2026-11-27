import { NextRequest, NextResponse } from 'next/server';
import { findUserByEmail } from '@/db/queries.ts';
import {
  assertCsrfProtection,
  createMfaChallengeToken,
  createSessionToken,
  isAdminEmail,
  serializeAuthUser,
  setSessionCookie,
  verifyPassword,
} from '@/lib/auth';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const user = await findUserByEmail(email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    if (user.isSuspended && !isAdminEmail(user.email)) {
      return NextResponse.json(
        { error: 'Your account has been suspended by an administrator.' },
        { status: 403 }
      );
    }

    if (user.mfaEnabled && user.totpSecret) {
      const mfaChallengeToken = createMfaChallengeToken(user.id);
      return NextResponse.json({
        mfaRequired: true,
        mfaChallengeToken,
      });
    }

    const sessionToken = createSessionToken(user.id);
    const response = NextResponse.json({
      mfaRequired: false,
      user: serializeAuthUser(user),
      token: sessionToken,
    });
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    console.error('Login route error:', error);
    return NextResponse.json(
      { error: 'Unable to sign in right now.' },
      { status: 500 }
    );
  }
}
