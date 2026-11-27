import { NextRequest, NextResponse } from 'next/server';
import { getAdminDashboardBundle, invalidatePublicPostCaches } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { getEmailDeliveryStatus } from '@/lib/mailer';
import { getR2ConfigStatus } from '@/lib/r2';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const rawDays = Number(request.nextUrl.searchParams.get('days') || '14');
    const days = rawDays === 7 || rawDays === 30 ? rawDays : 14;
    const bundle = await getAdminDashboardBundle(days);

    return NextResponse.json(
      {
        ...bundle,
        deliveryConfig: getEmailDeliveryStatus(),
        storageConfig: getR2ConfigStatus(),
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    return NextResponse.json(
      { error: 'Unable to load admin dashboard.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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
    const body = (await request.json().catch(() => ({}))) as { action?: unknown };
    if (body.action === 'flush_cache') {
      invalidatePublicPostCaches();
      return NextResponse.json({ flushed: true, timestamp: new Date().toISOString() });
    }
    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/admin/overview failed:', error);
    return NextResponse.json(
      { error: 'Unable to execute admin action.' },
      { status: 500 }
    );
  }
}
