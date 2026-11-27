import { NextRequest, NextResponse } from 'next/server';
import {
  adminDeleteReport,
  adminResolveReport,
  listAdminReports,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  const reports = await listAdminReports(100);
  return NextResponse.json({ reports });
}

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
      reportId?: unknown;
      status?: unknown;
      action?: unknown;
      adminNote?: unknown;
    };

    if (
      typeof body.reportId !== 'number' ||
      !Number.isInteger(body.reportId) ||
      body.reportId <= 0
    ) {
      return NextResponse.json({ error: 'Valid reportId is required.' }, { status: 400 });
    }

    const status =
      body.status === 'resolved' || body.status === 'dismissed' || body.status === 'open'
        ? body.status
        : null;
    if (!status) {
      return NextResponse.json({ error: 'Valid status is required.' }, { status: 400 });
    }

    const action =
      body.action === 'unpublish_post' ||
      body.action === 'delete_post' ||
      body.action === 'delete_comment' ||
      body.action === 'none'
        ? body.action
        : 'none';

    const ok = await adminResolveReport(body.reportId, user.id, {
      status,
      action,
      adminNote: typeof body.adminNote === 'string' ? body.adminNote : undefined,
    });

    if (!ok) {
      return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
    }

    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error('PATCH /api/admin/reports failed:', error);
    return NextResponse.json(
      { error: 'Unable to process moderation action.' },
      { status: 500 }
    );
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
    const body = (await request.json()) as { reportId?: unknown };
    if (
      typeof body.reportId !== 'number' ||
      !Number.isInteger(body.reportId) ||
      body.reportId <= 0
    ) {
      return NextResponse.json({ error: 'Valid reportId is required.' }, { status: 400 });
    }

    const deleted = await adminDeleteReport(body.reportId);
    if (!deleted) {
      return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/admin/reports failed:', error);
    return NextResponse.json(
      { error: 'Unable to delete report.' },
      { status: 500 }
    );
  }
}
