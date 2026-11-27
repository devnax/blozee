import { NextRequest, NextResponse } from 'next/server';
import { voteOnPostPoll } from '@/db/queries.ts';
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
      { error: 'Sign in required to vote in polls.' },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    const body = (await request.json()) as { optionIndex?: unknown };
    const optionIndex = Number(body.optionIndex);
    if (!Number.isInteger(optionIndex) || optionIndex < 0) {
      return NextResponse.json({ error: 'Invalid poll option.' }, { status: 400 });
    }

    const pollResults = await voteOnPostPoll(postId, authUser.id, optionIndex);
    return NextResponse.json({ pollResults });
  } catch (error) {
    if (error instanceof Error && error.message === 'POLL_NOT_FOUND') {
      return NextResponse.json({ error: 'Poll not found.' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'INVALID_POLL_OPTION') {
      return NextResponse.json({ error: 'Invalid poll option.' }, { status: 400 });
    }
    console.error('POST /api/posts/[id]/vote failed:', error);
    return NextResponse.json({ error: 'Unable to record vote.' }, { status: 500 });
  }
}
