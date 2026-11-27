import { NextRequest, NextResponse } from 'next/server';
import {
  consumeAuthVerificationToken,
  createAuthVerificationToken,
  findUserByEmail,
  updateUserPassword,
} from '@/db/queries.ts';
import { assertCsrfProtection, hashPassword } from '@/lib/auth';
import {
  getEmailDeliveryStatus,
  resolveAppBaseUrl,
  sendPasswordResetEmail,
} from '@/lib/mailer';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      action?: string;
      email?: string;
      token?: string;
      newPassword?: string;
    };

    if (body.action === 'request') {
      const email = (body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: 'Please enter a valid email.' }, { status: 400 });
      }

      const deliveryStatus = getEmailDeliveryStatus();
      const user = await findUserByEmail(email);
      if (user) {
        const resetToken = await createAuthVerificationToken(
          user.id,
          'password_reset',
          30
        );
        if (deliveryStatus.configured) {
          const result = await sendPasswordResetEmail({
            to: user.email,
            displayName: user.displayName,
            token: resetToken,
            appUrl: resolveAppBaseUrl(request),
          });
          if (result.status !== 'sent' && result.errorMessage) {
            console.warn('Password recovery email dispatch warning:', result.errorMessage);
          }
        }
      }

      return NextResponse.json({
        sent: true,
        emailConfigured: deliveryStatus.configured,
        message:
          'If an account matches that email, a password recovery link has been sent.',
      });
    }

    if (body.action === 'confirm') {
      if (!body.token || !body.newPassword || body.newPassword.length < 8) {
        return NextResponse.json(
          { error: 'Valid reset token and a new password (8+ characters) are required.' },
          { status: 400 }
        );
      }

      const userId = await consumeAuthVerificationToken(body.token, 'password_reset');
      if (!userId) {
        return NextResponse.json(
          { error: 'Reset token is invalid or expired.' },
          { status: 400 }
        );
      }

      await updateUserPassword(userId, hashPassword(body.newPassword));
      return NextResponse.json({ reset: true });
    }

    return NextResponse.json({ error: 'Invalid recovery action.' }, { status: 400 });
  } catch (error) {
    console.error('Password recovery route error:', error);
    return NextResponse.json(
      { error: 'Unable to process password recovery request.' },
      { status: 500 }
    );
  }
}
