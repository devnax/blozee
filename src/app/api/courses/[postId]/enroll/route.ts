import { NextRequest, NextResponse } from 'next/server';
import { toggleCourseEnrollment } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ postId: string }> }
) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json(
      { error: 'Sign in required to enroll in courses.' },
      { status: 401 }
    );
  }

  const { postId: rawId } = await context.params;
  const postId = Number(rawId);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid course ID.' }, { status: 400 });
  }

  try {
    const result = await toggleCourseEnrollment(postId, authUser.id);
    return NextResponse.json(result);
  } catch (error) {
    console.error('POST /api/courses/[postId]/enroll failed:', error);
    const message = error instanceof Error ? error.message : 'Unable to update enrollment.';
    return NextResponse.json(
      { error: message },
      { status: message.includes('not found') ? 404 : 500 }
    );
  }
}
