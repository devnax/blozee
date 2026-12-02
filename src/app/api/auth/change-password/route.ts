import { NextRequest, NextResponse } from 'next/server';
import {
  consumeAuthVerificationToken,
  createAuthVerificationToken,
  updateUserPassword,
} from '@/db/queries.ts';
import {
  assertCsrfProtection,
  getAuthUserFromRequest,
  hashPassword,
} from '@/lib/auth';
import {
  resolveAppBaseUrl,
  sendPasswordChangeConfirmEmail,
} from '@/lib/mailer';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const authUser = await getAuthUserFromRequest(request);
    if (!authUser) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }

    const body = (await request.json()) as {
      action?: string;
      token?: string;
      newPassword?: string;
    };

    if (body.action === 'request') {
      const token = await createAuthVerificationToken(
        authUser.id,
        'password_reset',
        30
      );
      const delivery = await sendPasswordChangeConfirmEmail({
        to: authUser.email,
        displayName: authUser.displayName,
        token,
        appUrl: resolveAppBaseUrl(request),
      });
      const emailSent = delivery.status === 'sent';
      if (!emailSent) {
        console.warn(
          'Password change email dispatch failed:',
          delivery.errorMessage || delivery.status
        );
        const isResendSandboxError = Boolean(
          delivery.errorMessage &&
            /only send testing emails|verify a domain/i.test(delivery.errorMessage)
        );
        return NextResponse.json(
          {
            error:
              delivery.status === 'not_configured'
                ? 'Email service is not configured. Set RESEND_API_KEY and MAIL_FROM to send confirmation emails.'
                : isResendSandboxError
                  ? 'Resend is still in test mode (onboarding@resend.dev), which only delivers to the Resend owner email. Verify your domain on Resend and set MAIL_FROM in your environment.'
                  : 'Unable to send confirmation email right now. Please try again later.',
          },
          { status: delivery.status === 'not_configured' ? 503 : 502 }
        );
      }

      return NextResponse.json({
        emailSent: true,
        channel: delivery.channel,
      });
    }

    if (body.action === 'confirm') {
      const token = (body.token || '').trim();
      const newPassword = body.newPassword || '';
      if (!token) {
        return NextResponse.json(
          { error: 'Confirmation token from your email is required.' },
          { status: 400 }
        );
      }
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: 'New password must be at least 8 characters.' },
          { status: 400 }
        );
      }

      const matchedUserId = await consumeAuthVerificationToken(
        token,
        'password_reset',
        authUser.id
      );
      if (!matchedUserId || matchedUserId !== authUser.id) {
        return NextResponse.json(
          { error: 'Confirmation token is invalid or expired.' },
          { status: 400 }
        );
      }

      await updateUserPassword(authUser.id, hashPassword(newPassword));
      return NextResponse.json({ updated: true });
    }

    return NextResponse.json({ error: 'Invalid password change action.' }, { status: 400 });
  } catch (error) {
    console.error('Change password route error:', error);
    return NextResponse.json(
      { error: 'Unable to update password right now.' },
      { status: 500 }
    );
  }
}
