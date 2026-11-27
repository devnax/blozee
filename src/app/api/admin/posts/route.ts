import { NextRequest, NextResponse } from 'next/server';
import {
  adminBulkDeletePosts,
  adminBulkUpdatePosts,
  adminDeletePost,
  adminUpdatePost,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { BLOG_CATEGORIES, type BlogCategory } from '@/lib/constants';

function parseIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter(
        (id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0
      )
    )
  ).slice(0, 100);
}

export async function PATCH(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      postId?: unknown;
      postIds?: unknown;
      status?: unknown;
      category?: unknown;
      title?: unknown;
    };

    const status =
      body.status === 'published' || body.status === 'draft' ? body.status : undefined;
    const category =
      typeof body.category === 'string' &&
      (BLOG_CATEGORIES as readonly string[]).includes(body.category)
        ? (body.category as BlogCategory)
        : undefined;
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : undefined;

    const bulkIds = parseIdList(body.postIds);
    if (bulkIds.length > 0) {
      if (!status && !category) {
        return NextResponse.json(
          { error: 'Status or category is required for bulk update.' },
          { status: 400 }
        );
      }
      const count = await adminBulkUpdatePosts(bulkIds, { status, category });
      return NextResponse.json({ updated: true, count });
    }

    if (
      typeof body.postId !== 'number' ||
      !Number.isInteger(body.postId) ||
      body.postId <= 0
    ) {
      return NextResponse.json({ error: 'Valid postId is required.' }, { status: 400 });
    }

    if (!status && !category && !title) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const updated = await adminUpdatePost(body.postId, { status, category, title });
    if (!updated) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    return NextResponse.json({ updated: true, post: updated });
  } catch (error) {
    console.error('PATCH /api/admin/posts failed:', error);
    return NextResponse.json(
      { error: 'Unable to update post.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { postId?: unknown; postIds?: unknown };
    const bulkIds = parseIdList(body.postIds);
    if (bulkIds.length > 0) {
      const count = await adminBulkDeletePosts(bulkIds);
      return NextResponse.json({ deleted: true, count });
    }

    if (
      typeof body.postId !== 'number' ||
      !Number.isInteger(body.postId) ||
      body.postId <= 0
    ) {
      return NextResponse.json({ error: 'Valid postId is required.' }, { status: 400 });
    }

    const deleted = await adminDeletePost(body.postId);
    if (!deleted) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/admin/posts failed:', error);
    return NextResponse.json(
      { error: 'Unable to delete post.' },
      { status: 500 }
    );
  }
}
