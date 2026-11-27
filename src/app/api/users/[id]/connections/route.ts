import { NextRequest, NextResponse } from 'next/server';
import { getUserFollowConnections } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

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
    const data = await getUserFollowConnections(targetId, authUser?.id ?? null);
    if (!data) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/users/[id]/connections failed:', error);
    return NextResponse.json(
      { error: 'Unable to load followers and following lists.' },
      { status: 500 }
    );
  }
}
