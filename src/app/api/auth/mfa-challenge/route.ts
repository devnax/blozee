import { NextRequest, NextResponse } from 'next/server';
import { findUserById } from '@/db/queries.ts';
import {
  assertCsrfProtection,
  createSessionToken,
  isAdminEmail,
  serializeAuthUser,
  setSessionCookie,
  verifySignedToken,
} from '@/lib/auth';
import { verifyTotpCode } from '@/lib/totp';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      mfaChallengeToken?: string;
      code?: string;
    };

    if (!body.mfaChallengeToken || !body.code) {
      return NextResponse.json(
        { error: 'MFA challenge token and 6-digit code are required.' },
        { status: 400 }
      );
    }

    const verifiedChallenge = verifySignedToken(body.mfaChallengeToken, 'mfa');
    if (!verifiedChallenge) {
      return NextResponse.json(
        { error: 'MFA challenge expired. Please sign in again.' },
        { status: 401 }
      );
    }

    const user = await findUserById(verifiedChallenge.userId);
    if (!user || !user.mfaEnabled || !user.totpSecret) {
      return NextResponse.json({ error: 'MFA is not active for this account.' }, { status: 400 });
    }
    if (user.isSuspended && !isAdminEmail(user.email)) {
      return NextResponse.json(
        { error: 'Your account has been suspended by an administrator.' },
        { status: 403 }
      );
    }

    if (!verifyTotpCode(user.totpSecret, body.code)) {
      return NextResponse.json(
        { error: 'Invalid 6-digit authenticator code.' },
        { status: 401 }
      );
    }

    const sessionToken = createSessionToken(user.id);
    const response = NextResponse.json({
      user: serializeAuthUser(user),
      token: sessionToken,
    });
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    console.error('MFA challenge route error:', error);
    return NextResponse.json({ error: 'Unable to verify MFA code.' }, { status: 500 });
  }
}
