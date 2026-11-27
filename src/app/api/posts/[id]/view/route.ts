import { NextRequest, NextResponse } from 'next/server';
import { getPostByIdForViewer, recordPostView, recordUserActivity } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { getPostPath } from '@/lib/sanitize';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    await recordPostView(postId);
    const authUser = await getAuthUserFromRequest(request);
    if (authUser) {
      const post = await getPostByIdForViewer(postId, authUser.id).catch(() => null);
      if (post) {
        await recordUserActivity(authUser.id, {
          type: 'view_post',
          targetType: 'post',
          targetId: post.id,
          targetSlug: post.slug,
          targetTitle: post.title,
          targetUrl: getPostPath(post),
        }).catch(() => {});
      }
    }
    return NextResponse.json({ recorded: true });
  } catch (error) {
    console.error('POST /api/posts/[id]/view failed:', error);
    return NextResponse.json({ error: 'Unable to record view.' }, { status: 500 });
  }
}
