import { NextRequest, NextResponse } from 'next/server';
import {
  consumeAuthVerificationToken,
  createAuthVerificationToken,
  findUserById,
  markUserEmailVerified,
} from '@/db/queries.ts';
import {
  assertCsrfProtection,
  getAuthUserFromRequest,
  serializeAuthUser,
} from '@/lib/auth';
import { resolveAppBaseUrl, sendVerificationEmail } from '@/lib/mailer';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { action?: string; token?: string };

    if (body.action === 'resend') {
      const authUser = await getAuthUserFromRequest(request);
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      if (authUser.emailVerified) {
        return NextResponse.json({ alreadyVerified: true });
      }
      const verifyToken = await createAuthVerificationToken(
        authUser.id,
        'email_verify',
        60
      );
      const delivery = await sendVerificationEmail({
        to: authUser.email,
        displayName: authUser.displayName,
        token: verifyToken,
        appUrl: resolveAppBaseUrl(request),
      });
      const emailSent = delivery.status === 'sent';
      return NextResponse.json({
        emailSent,
        channel: delivery.channel,
        errorMessage: delivery.errorMessage,
        ...(emailSent ? {} : { verificationToken: verifyToken }),
      });
    }

    if (!body.token) {
      return NextResponse.json({ error: 'Verification token is required.' }, { status: 400 });
    }

    const userId = await consumeAuthVerificationToken(body.token, 'email_verify');
    if (!userId) {
      return NextResponse.json(
        { error: 'Verification token is invalid or expired.' },
        { status: 400 }
      );
    }

    const updated = await markUserEmailVerified(userId);
    const userRow = updated ?? (await findUserById(userId));
    return NextResponse.json({
      verified: true,
      user: userRow ? serializeAuthUser(userRow) : null,
    });
  } catch (error) {
    console.error('Verify email route error:', error);
    return NextResponse.json(
      { error: 'Unable to verify email right now.' },
      { status: 500 }
    );
  }
}
