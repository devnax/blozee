import { NextRequest, NextResponse } from 'next/server';
import { togglePostLike } from '@/db/queries.ts';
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
    return NextResponse.json({ error: 'Sign in required to like essays.' }, { status: 401 });
  }
  if (!authUser.emailVerified) {
    return NextResponse.json(
      { error: 'Please verify your email address before liking essays.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    const result = await togglePostLike(postId, authUser.id);
    return NextResponse.json(result);
  } catch (error) {
    console.error('POST /api/posts/[id]/like failed:', error);
    return NextResponse.json({ error: 'Unable to toggle like.' }, { status: 500 });
  }
}
