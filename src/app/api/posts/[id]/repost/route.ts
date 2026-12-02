import { NextRequest, NextResponse } from 'next/server';
import { getPostByIdForViewer, togglePostRepost } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json(
      { error: 'Sign in required to repost essays.' },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    let comment: string | undefined;
    let remove: boolean | undefined;
    try {
      const text = await request.text();
      if (text.trim()) {
        const parsed = JSON.parse(text) as { comment?: unknown; remove?: unknown };
        if (typeof parsed.comment === 'string') {
          comment = parsed.comment;
        }
        if (typeof parsed.remove === 'boolean') {
          remove = parsed.remove;
        }
      }
    } catch {
      // Empty or non-JSON body defaults to simple toggle
    }

    const result = await togglePostRepost(postId, authUser.id, {
      comment,
      remove,
    });
    const repostPost =
      result.reposted && result.repostPostId
        ? await getPostByIdForViewer(result.repostPostId, authUser.id)
        : null;
    return NextResponse.json({ ...result, repostPost });
  } catch (error) {
    if (error instanceof Error && error.message === 'SELF_REPOST') {
      return NextResponse.json(
        { error: 'You can only repost essays written by other authors.' },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === 'POST_NOT_FOUND') {
      return NextResponse.json({ error: 'Published essay not found.' }, { status: 404 });
    }
    console.error('POST /api/posts/[id]/repost failed:', error);
    return NextResponse.json({ error: 'Unable to update repost.' }, { status: 500 });
  }
}
