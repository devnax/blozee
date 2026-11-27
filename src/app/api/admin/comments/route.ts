import { NextRequest, NextResponse } from 'next/server';
import { adminBulkDeleteComments, adminDeleteComment } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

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
    const body = (await request.json()) as {
      commentId?: unknown;
      commentIds?: unknown;
    };

    if (Array.isArray(body.commentIds)) {
      const bulkIds = Array.from(
        new Set(
          body.commentIds.filter(
            (id): id is number =>
              typeof id === 'number' && Number.isInteger(id) && id > 0
          )
        )
      ).slice(0, 100);
      if (bulkIds.length === 0) {
        return NextResponse.json({ error: 'Valid commentIds are required.' }, { status: 400 });
      }
      const count = await adminBulkDeleteComments(bulkIds);
      return NextResponse.json({ deleted: true, count });
    }

    if (
      typeof body.commentId !== 'number' ||
      !Number.isInteger(body.commentId) ||
      body.commentId <= 0
    ) {
      return NextResponse.json({ error: 'Valid commentId is required.' }, { status: 400 });
    }

    const deleted = await adminDeleteComment(body.commentId);
    if (!deleted) {
      return NextResponse.json({ error: 'Comment not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/admin/comments failed:', error);
    return NextResponse.json(
      { error: 'Unable to delete comment.' },
      { status: 500 }
    );
  }
}
