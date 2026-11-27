import { NextRequest, NextResponse } from 'next/server';
import { createContentReport } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Please sign in to submit a report.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      targetType?: unknown;
      postId?: unknown;
      commentId?: unknown;
      reason?: unknown;
      details?: unknown;
    };

    const targetType =
      body.targetType === 'comment'
        ? 'comment'
        : body.targetType === 'post'
          ? 'post'
          : null;
    if (!targetType) {
      return NextResponse.json({ error: 'Invalid target type.' }, { status: 400 });
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length < 2) {
      return NextResponse.json(
        { error: 'Please select a reason for this report.' },
        { status: 400 }
      );
    }

    const postId =
      typeof body.postId === 'number' && Number.isInteger(body.postId) && body.postId > 0
        ? body.postId
        : null;
    const commentId =
      typeof body.commentId === 'number' &&
      Number.isInteger(body.commentId) &&
      body.commentId > 0
        ? body.commentId
        : null;

    if (targetType === 'post' && !postId) {
      return NextResponse.json({ error: 'Valid postId is required.' }, { status: 400 });
    }
    if (targetType === 'comment' && !commentId) {
      return NextResponse.json({ error: 'Valid commentId is required.' }, { status: 400 });
    }

    const details = typeof body.details === 'string' ? body.details.trim() : '';
    const result = await createContentReport({
      reporterId: user.id,
      targetType,
      postId,
      commentId,
      reason,
      details,
    });

    return NextResponse.json(
      {
        reported: true,
        reportId: result.reportId,
        duplicate: result.duplicate,
      },
      { status: result.duplicate ? 200 : 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to submit report.';
    const status = message.includes('not found') ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
