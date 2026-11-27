import { NextRequest, NextResponse } from 'next/server';
import { getAuthorPublicProfile, toggleUserFollow } from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const targetId = Number(id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  }

  try {
    const authUser = await getAuthUserFromRequest(request);
    const profile = await getAuthorPublicProfile(targetId, authUser?.id ?? null);
    if (!profile) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ profile });
  } catch (error) {
    console.error('GET /api/users/[id]/follow failed:', error);
    return NextResponse.json({ error: 'Unable to load profile.' }, { status: 500 });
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
    return NextResponse.json({ error: 'Sign in required to follow authors.' }, { status: 401 });
  }

  const { id } = await context.params;
  const targetId = Number(id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  }
  if (targetId === authUser.id) {
    return NextResponse.json({ error: 'You cannot follow yourself.' }, { status: 400 });
  }

  try {
    const result = await toggleUserFollow(authUser.id, targetId);
    return NextResponse.json(result);
  } catch (error) {
    console.error('POST /api/users/[id]/follow failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update follow status.' },
      { status: 500 }
    );
  }
}
