import { NextRequest, NextResponse } from 'next/server';
import { adminDeleteUser, adminUpdateUser } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function PATCH(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      userId?: unknown;
      emailVerified?: unknown;
      mfaEnabled?: unknown;
      isSuspended?: unknown;
      displayName?: unknown;
      bio?: unknown;
    };

    if (
      typeof body.userId !== 'number' ||
      !Number.isInteger(body.userId) ||
      body.userId <= 0
    ) {
      return NextResponse.json({ error: 'Valid userId is required.' }, { status: 400 });
    }

    const updated = await adminUpdateUser(body.userId, {
      emailVerified:
        typeof body.emailVerified === 'boolean' ? body.emailVerified : undefined,
      mfaEnabled: typeof body.mfaEnabled === 'boolean' ? body.mfaEnabled : undefined,
      isSuspended:
        typeof body.isSuspended === 'boolean' ? body.isSuspended : undefined,
      displayName:
        typeof body.displayName === 'string' ? body.displayName.trim() : undefined,
      bio: typeof body.bio === 'string' ? body.bio : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json({ updated: true, userId: updated.id });
  } catch (error) {
    console.error('PATCH /api/admin/users failed:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to update user.';
    const status = message.includes('Primary admin') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { userId?: unknown };
    if (
      typeof body.userId !== 'number' ||
      !Number.isInteger(body.userId) ||
      body.userId <= 0
    ) {
      return NextResponse.json({ error: 'Valid userId is required.' }, { status: 400 });
    }

    const result = await adminDeleteUser(body.userId, user.id);
    if (!result.deleted) {
      return NextResponse.json(
        { error: result.reason || 'Unable to delete user.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/admin/users failed:', error);
    return NextResponse.json(
      { error: 'Unable to delete user.' },
      { status: 500 }
    );
  }
}
