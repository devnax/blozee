import { NextRequest, NextResponse } from 'next/server';
import {
  createPostComment,
  listPostComments,
  removePostComment,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { VALIDATION_LIMITS } from '@/lib/constants';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    const comments = await listPostComments(postId);
    return NextResponse.json({ comments });
  } catch (error) {
    console.error('GET /api/posts/[id]/comments failed:', error);
    return NextResponse.json({ error: 'Unable to load comments.' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required to comment.' }, { status: 401 });
  }
  if (!authUser.emailVerified) {
    return NextResponse.json(
      { error: 'Please verify your email address before commenting.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    const body = (await request.json()) as {
      body?: string;
      parentId?: number | null;
      mediaUrl?: string;
      mediaType?: string;
    };
    const text = (body.body || '').trim();
    const rawMediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';
    const mediaUrl =
      rawMediaUrl &&
      (rawMediaUrl.startsWith('/') ||
        rawMediaUrl.startsWith('https://') ||
        rawMediaUrl.startsWith('http://'))
        ? rawMediaUrl.slice(0, 1200)
        : '';
    const mediaType =
      body.mediaType === 'gif'
        ? 'gif'
        : mediaUrl
          ? 'image'
          : '';

    if ((!text && !mediaUrl) || text.length > VALIDATION_LIMITS.COMMENT_BODY_MAX) {
      return NextResponse.json(
        { error: 'Add comment text or attach an image/GIF (max 2,000 characters).' },
        { status: 400 }
      );
    }

    let parentId: number | null = null;
    if (body.parentId !== undefined && body.parentId !== null) {
      const parsedParent = Number(body.parentId);
      if (!Number.isInteger(parsedParent) || parsedParent <= 0) {
        return NextResponse.json(
          { error: 'Invalid parent comment ID.' },
          { status: 400 }
        );
      }
      parentId = parsedParent;
    }

    const comment = await createPostComment(postId, authUser.id, text, parentId, {
      url: mediaUrl,
      type: mediaType,
    });
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    console.error('POST /api/posts/[id]/comments failed:', error);
    const message =
      error instanceof Error &&
      (error.message.includes('not found') || error.message.includes('Parent comment'))
        ? error.message
        : 'Unable to submit comment.';
    const status = message.includes('not found') ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const postId = Number(id);
  const commentId = Number(request.nextUrl.searchParams.get('commentId'));
  if (!Number.isInteger(postId) || !Number.isInteger(commentId)) {
    return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });
  }

  try {
    const removed = await removePostComment(commentId, postId, authUser.id);
    if (!removed) {
      return NextResponse.json(
        { error: 'Comment not found or unauthorized.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/posts/[id]/comments failed:', error);
    return NextResponse.json({ error: 'Unable to delete comment.' }, { status: 500 });
  }
}
