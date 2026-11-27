import { NextRequest, NextResponse } from 'next/server';
import {
  createAuthVerificationToken,
  findUserByEmail,
  registerEmailUser,
} from '@/db/queries.ts';
import {
  assertCsrfProtection,
  createSessionToken,
  hashPassword,
  serializeAuthUser,
  setSessionCookie,
} from '@/lib/auth';
import { notifyAdminOfNewUserSignup, resolveAppBaseUrl, sendVerificationEmail } from '@/lib/mailer';

import { isValidUsername, normalizeUsername } from '@/lib/sanitize';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      displayName?: string;
      username?: string;
    };

    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const displayName = (body.displayName || '').trim();
    const rawUsername = body.username !== undefined ? body.username.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }
    if (displayName.length < 2 || displayName.length > 80) {
      return NextResponse.json(
        { error: 'Display name must be between 2 and 80 characters.' },
        { status: 400 }
      );
    }
    if (rawUsername && !isValidUsername(rawUsername)) {
      return NextResponse.json(
        {
          error:
            'Username must be 3–30 lowercase letters, numbers, underscores, or hyphens (cannot be only numbers).',
        },
        { status: 400 }
      );
    }

    const existing = await findUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const created = await registerEmailUser({
      email,
      passwordHash,
      displayName,
      username: rawUsername ? normalizeUsername(rawUsername) : undefined,
    });
    const verifyToken = await createAuthVerificationToken(created.id, 'email_verify', 60);
    const sessionToken = createSessionToken(created.id);
    const appUrl = resolveAppBaseUrl(request);

    let emailSent = false;
    try {
      const [verifyResult] = await Promise.all([
        sendVerificationEmail({
          to: created.email,
          displayName: created.displayName,
          token: verifyToken,
          appUrl,
        }),
        notifyAdminOfNewUserSignup({
          userId: created.id,
          displayName: created.displayName,
          email: created.email,
          authProvider: 'email',
        }),
      ]);
      emailSent = verifyResult.status === 'sent';
    } catch (notifyError) {
      console.error('Registration email dispatch failed:', notifyError);
    }

    const response = NextResponse.json(
      {
        user: serializeAuthUser(created),
        token: sessionToken,
        emailSent,
        ...(emailSent ? {} : { verificationToken: verifyToken }),
      },
      { status: 201 }
    );
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      return NextResponse.json(
        { error: 'That username is already taken. Please choose another.' },
        { status: 409 }
      );
    }
    if (error instanceof Error && error.message === 'INVALID_USERNAME') {
      return NextResponse.json(
        {
          error:
            'Username must be 3–30 lowercase letters, numbers, underscores, or hyphens (cannot be only numbers).',
        },
        { status: 400 }
      );
    }
    console.error('Register route error:', error);
    return NextResponse.json(
      { error: 'Unable to complete registration right now.' },
      { status: 500 }
    );
  }
}
