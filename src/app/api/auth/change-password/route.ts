import { NextRequest, NextResponse } from 'next/server';
import { findUserById, updateUserPassword } from '@/db/queries.ts';
import {
  assertCsrfProtection,
  getAuthUserFromRequest,
  hashPassword,
  verifyPassword,
} from '@/lib/auth';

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
      currentPassword?: string;
      newPassword?: string;
    };

    const currentPassword = body.currentPassword || '';
    const newPassword = body.newPassword || '';

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: 'New password must be at least 8 characters.' },
        { status: 400 }
      );
    }

    const userRow = await findUserById(authUser.id);
    if (!userRow) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    if (userRow.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, userRow.passwordHash)) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 401 }
        );
      }
    }

    await updateUserPassword(authUser.id, hashPassword(newPassword));
    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error('Change password route error:', error);
    return NextResponse.json(
      { error: 'Unable to update password right now.' },
      { status: 500 }
    );
  }
}
