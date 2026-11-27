import { NextRequest, NextResponse } from 'next/server';
import { listTrendingWriters } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const authUser = await getAuthUserFromRequest(request);
    const limitParam = Number(request.nextUrl.searchParams.get('limit') || '6');
    const limit =
      Number.isFinite(limitParam) && limitParam > 0
        ? Math.min(limitParam, 15)
        : 6;
    const writers = await listTrendingWriters(authUser?.id ?? null, limit);
    return NextResponse.json(
      { writers },
      {
        headers: authUser
          ? { 'Cache-Control': 'private, no-store' }
          : { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
      }
    );
  } catch (error) {
    console.error('GET /api/users/trending failed:', error);
    return NextResponse.json(
      { error: 'Unable to load trending writers.' },
      { status: 500 }
    );
  }
}
