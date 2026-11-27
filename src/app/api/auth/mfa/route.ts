import { NextRequest, NextResponse } from 'next/server';
import { findUserById, updateUserProfileRecord } from '@/db/queries.ts';
import {
  assertCsrfProtection,
  getAuthUserFromRequest,
  serializeAuthUser,
} from '@/lib/auth';
import { generateTotpSecret, verifyTotpCode } from '@/lib/totp';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action?: string;
      secret?: string;
      code?: string;
    };

    if (body.action === 'setup') {
      const secret = generateTotpSecret(20);
      const accountLabel = encodeURIComponent(authUser.email);
      const otpauthUri = `otpauth://totp/blozee:${accountLabel}?secret=${secret}&issuer=blozee&algorithm=SHA1&digits=6&period=30`;
      return NextResponse.json({ secret, otpauthUri });
    }

    if (body.action === 'enable') {
      if (!body.secret || !body.code) {
        return NextResponse.json(
          { error: 'Secret key and 6-digit code are required.' },
          { status: 400 }
        );
      }
      if (!verifyTotpCode(body.secret, body.code)) {
        return NextResponse.json(
          { error: 'Invalid 6-digit authenticator code.' },
          { status: 400 }
        );
      }

      const updated = await updateUserProfileRecord(authUser.id, {
        mfaEnabled: true,
        totpSecret: body.secret,
      });
      return NextResponse.json({
        user: updated ? serializeAuthUser(updated) : authUser,
      });
    }

    if (body.action === 'disable') {
      const userRow = await findUserById(authUser.id);
      if (!userRow || !userRow.mfaEnabled) {
        return NextResponse.json({ error: 'MFA is not enabled.' }, { status: 400 });
      }
      if (!body.code || !verifyTotpCode(userRow.totpSecret, body.code)) {
        return NextResponse.json(
          { error: 'Enter your current 6-digit authenticator code to disable MFA.' },
          { status: 400 }
        );
      }

      const updated = await updateUserProfileRecord(authUser.id, {
        mfaEnabled: false,
        totpSecret: '',
      });
      return NextResponse.json({
        user: updated ? serializeAuthUser(updated) : authUser,
      });
    }

    return NextResponse.json({ error: 'Unsupported MFA action.' }, { status: 400 });
  } catch (error) {
    console.error('MFA management route error:', error);
    return NextResponse.json(
      { error: 'Unable to update MFA settings.' },
      { status: 500 }
    );
  }
}
