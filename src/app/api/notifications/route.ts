import { NextRequest, NextResponse } from 'next/server';
import {
  clearUserNotifications,
  deleteUserNotification,
  listTrendingPosts,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const authUser = await getAuthUserFromRequest(request);
    const trending = await listTrendingPosts(6);
    const userNotifications = authUser ? await listUserNotifications(authUser.id) : [];
    const unreadCount = userNotifications.filter((n) => !n.read).length;

    return NextResponse.json({
      notifications: userNotifications,
      unreadCount,
      trending,
    });
  } catch (error) {
    console.error('GET /api/notifications failed:', error);
    return NextResponse.json(
      { error: 'Unable to load activity feed.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { notificationId?: unknown; markAll?: unknown };
    if (body.markAll === true) {
      await markAllNotificationsRead(authUser.id);
      return NextResponse.json({ updated: true });
    }
    if (
      typeof body.notificationId === 'number' &&
      Number.isInteger(body.notificationId) &&
      body.notificationId > 0
    ) {
      await markNotificationRead(authUser.id, body.notificationId);
      return NextResponse.json({ updated: true });
    }
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/notifications failed:', error);
    return NextResponse.json(
      { error: 'Unable to update notifications.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    let body: { notificationId?: unknown; clearAll?: unknown } = {};
    try {
      body = (await request.json()) as { notificationId?: unknown; clearAll?: unknown };
    } catch {
      body = {};
    }

    if (body.clearAll === true) {
      await clearUserNotifications(authUser.id);
      return NextResponse.json({ deleted: true });
    }

    if (
      typeof body.notificationId === 'number' &&
      Number.isInteger(body.notificationId) &&
      body.notificationId > 0
    ) {
      await deleteUserNotification(authUser.id, body.notificationId);
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  } catch (error) {
    console.error('DELETE /api/notifications failed:', error);
    return NextResponse.json(
      { error: 'Unable to dismiss notifications.' },
      { status: 500 }
    );
  }
}
