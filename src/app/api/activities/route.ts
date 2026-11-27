import { NextRequest, NextResponse } from 'next/server';
import {
  clearUserActivities,
  deleteUserActivity,
  listUserActivities,
  recordUserActivity,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import type { UserActivityType } from '@/lib/types';

const ALLOWED_ACTIVITY_TYPES = new Set<UserActivityType>([
  'search',
  'view_post',
  'like_post',
  'comment_post',
  'visit_profile',
]);

function normalizeRelativeUrl(raw: string | undefined | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) {
    return s.slice(0, 300);
  }
  return '';
}

export async function GET(request: NextRequest) {
  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ activities: [] });
  }

  try {
    const limitParam = Number(request.nextUrl.searchParams.get('limit') || '16');
    const activities = await listUserActivities(
      authUser.id,
      Number.isFinite(limitParam) ? limitParam : 16
    );
    return NextResponse.json(
      { activities },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    console.error('GET /api/activities failed:', error);
    return NextResponse.json(
      { error: 'Unable to load activity history.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      type?: string;
      queryText?: string;
      targetType?: string;
      targetId?: number | null;
      targetSlug?: string;
      targetTitle?: string;
      targetUrl?: string;
    };

    const rawType = String(body.type || 'search').trim() as UserActivityType;
    if (!ALLOWED_ACTIVITY_TYPES.has(rawType)) {
      return NextResponse.json({ error: 'Invalid activity type.' }, { status: 400 });
    }

    const created = await recordUserActivity(authUser.id, {
      type: rawType,
      queryText: body.queryText,
      targetType: body.targetType,
      targetId: typeof body.targetId === 'number' ? body.targetId : null,
      targetSlug: body.targetSlug,
      targetTitle: body.targetTitle,
      targetUrl: normalizeRelativeUrl(body.targetUrl),
    });

    return NextResponse.json({ activity: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/activities failed:', error);
    return NextResponse.json(
      { error: 'Unable to record activity.' },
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
    const idParam = request.nextUrl.searchParams.get('id');
    const clearAll = request.nextUrl.searchParams.get('all') === '1';

    if (clearAll) {
      await clearUserActivities(authUser.id);
      return NextResponse.json({ cleared: true });
    }

    const activityId = Number(idParam);
    if (!Number.isInteger(activityId) || activityId <= 0) {
      return NextResponse.json({ error: 'Invalid activity ID.' }, { status: 400 });
    }

    const removed = await deleteUserActivity(authUser.id, activityId);
    return NextResponse.json({ deleted: removed });
  } catch (error) {
    console.error('DELETE /api/activities failed:', error);
    return NextResponse.json(
      { error: 'Unable to remove activity.' },
      { status: 500 }
    );
  }
}
