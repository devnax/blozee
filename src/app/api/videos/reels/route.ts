import { NextRequest, NextResponse } from 'next/server';
import { listReelsVideos } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const authUser = await getAuthUserFromRequest(request);
    const rawFilter = request.nextUrl.searchParams.get('filter');
    const filter =
      rawFilter === 'following'
        ? 'following'
        : rawFilter === 'trending'
          ? 'trending'
          : 'all';
    const initialPostIdParam = Number(
      request.nextUrl.searchParams.get('initialPostId') || '0'
    );
    const initialPostSlugParam =
      request.nextUrl.searchParams.get('initialPostSlug')?.trim() || null;
    const limitParam = Number(request.nextUrl.searchParams.get('limit') || '12');
    const offsetParam = Number(request.nextUrl.searchParams.get('offset') || '0');

    const result = await listReelsVideos(authUser?.id ?? null, {
      filter,
      initialPostId:
        Number.isInteger(initialPostIdParam) && initialPostIdParam > 0
          ? initialPostIdParam
          : null,
      initialPostSlug: initialPostSlugParam,
      limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 12,
      offset: Number.isFinite(offsetParam) && offsetParam > 0 ? offsetParam : 0,
    });

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('GET /api/videos/reels failed:', error);
    return NextResponse.json(
      { error: 'Unable to load reels videos.' },
      { status: 500 }
    );
  }
}
