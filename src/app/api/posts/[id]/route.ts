import { NextRequest, NextResponse } from 'next/server';
import {
  deleteBlogPost,
  getPostByIdForViewer,
  getPostPageBundle,
  updateBlogPost,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { deleteManagedMediaByUrl } from '@/lib/r2';
import { BLOG_CATEGORIES, VALIDATION_LIMITS, type BlogCategory } from '@/lib/constants';
import { renderPostContentToHtml } from '@/lib/markdown';
import {
  buildExcerpt,
  estimateReadingTime,
  normalizeImageReference,
  normalizePostType,
  normalizeTemplateType,
  sanitizeHtml,
  sanitizeTemplateData,
} from '@/lib/sanitize';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: 'Invalid post identifier.' }, { status: 400 });
  }

  try {
    const authUser = await getAuthUserFromRequest(request);
    const bundle = await getPostPageBundle(
      id,
      authUser?.id ?? null,
      Boolean(authUser?.isAdmin)
    );
    if (!bundle) {
      return NextResponse.json({ error: 'Essay not found.' }, { status: 404 });
    }

    return NextResponse.json(
      {
        post: bundle.post,
        authorProfile: bundle.authorProfile,
        authorPosts: bundle.authorPosts,
        relatedPosts: bundle.relatedPosts,
      },
      {
        headers: authUser
          ? { 'Cache-Control': 'private, no-store' }
          : { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
      }
    );
  } catch (error) {
    console.error('GET /api/posts/[id] failed:', error);
    return NextResponse.json({ error: 'Unable to load essay.' }, { status: 500 });
  }
}

export async function PATCH(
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
  if (!authUser.emailVerified) {
    return NextResponse.json(
      { error: 'Please verify your email address before editing.' },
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
      title?: string;
      subtitle?: string;
      contentType?: string;
      content?: string;
      contentHtml?: string;
      coverImage?: string;
      category?: string;
      tags?: string[];
      status?: string;
      visibility?: string;
      allowedUserIds?: number[];
      scheduledAt?: string | null;
      mentions?: string[];
      type?: string;
      templateType?: string;
      templateData?: unknown;
      courseLessons?: import('@/lib/types').CourseLessonItem[];
    };

    const rawTitle = (body.title || '').trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
    const subtitle = (body.subtitle || '').trim().slice(0, VALIDATION_LIMITS.SUBTITLE_MAX);
    const reqContentType = body.contentType === 'markdown' ? 'markdown' : 'text';
    const hasRawContent = typeof body.content === 'string';
    const rawContent = hasRawContent ? body.content! : undefined;
    const contentHtml = hasRawContent
      ? renderPostContentToHtml(rawContent!, reqContentType)
      : sanitizeHtml(body.contentHtml || '');
    const derivedLine = contentHtml
      .replace(/<\/(h[1-6]|p|div|li|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .find((l) => l.length >= 2);
    const templateType =
      body.templateType !== undefined
        ? normalizeTemplateType(body.templateType)
        : undefined;
    const isNormalFeedTemplate =
      templateType === 'post' || templateType === 'text' || templateType === 'product';
    const title = (
      rawTitle || (isNormalFeedTemplate ? '' : derivedLine || '')
    ).slice(0, VALIDATION_LIMITS.TITLE_MAX);
    const coverImage = normalizeImageReference(body.coverImage);
    const category = (BLOG_CATEGORIES as readonly string[]).includes(body.category || '')
      ? (body.category as BlogCategory)
      : isNormalFeedTemplate
        ? ''
        : 'Essays';
    const tags = Array.isArray(body.tags)
      ? body.tags
          .map((t) => String(t).trim().replace(/^#+/, '').toLowerCase().slice(0, VALIDATION_LIMITS.TAG_MAX_LENGTH))
          .filter(Boolean)
          .slice(0, VALIDATION_LIMITS.TAG_MAX_COUNT)
      : [];
    const status = body.status === 'draft' ? 'draft' : 'published';
    const postType =
      body.type !== undefined
        ? normalizePostType(body.type, templateType)
        : templateType !== undefined
          ? normalizePostType(undefined, templateType)
          : undefined;
    const templateData =
      templateType !== undefined && body.templateData !== undefined
        ? sanitizeTemplateData(templateType, body.templateData)
        : undefined;
    const visibility =
      body.visibility !== undefined
        ? (await import('@/lib/sanitize')).normalizeVisibility(body.visibility)
        : undefined;
    const allowedUserIds =
      body.allowedUserIds !== undefined
        ? (await import('@/lib/sanitize')).normalizeAllowedUserIds(body.allowedUserIds)
        : undefined;
    let scheduledAt: Date | null | undefined = undefined;
    if (body.scheduledAt === null || body.scheduledAt === '') {
      scheduledAt = null;
    } else if (typeof body.scheduledAt === 'string') {
      const parsed = new Date(body.scheduledAt);
      if (!Number.isNaN(parsed.getTime())) scheduledAt = parsed;
    }

    const hasTemplateData =
      templateData && Object.keys(templateData).length > 0;
    if (!title && !contentHtml && !rawContent?.trim() && !hasTemplateData) {
      return NextResponse.json(
        { error: 'Post content cannot be empty.' },
        { status: 400 }
      );
    }

    const updated = await updateBlogPost(
      postId,
      authUser.id,
      {
        title,
        subtitle,
        ...(body.contentType !== undefined
          ? { contentType: body.contentType === 'markdown' ? 'markdown' : 'text' }
          : {}),
        ...(typeof body.content === 'string' ? { content: body.content } : {}),
        contentHtml,
        excerpt: isNormalFeedTemplate ? '' : buildExcerpt(subtitle, contentHtml),
        coverImage,
        category,
        tags,
        status,
        visibility,
        allowedUserIds,
        scheduledAt,
        mentions: Array.isArray(body.mentions) ? body.mentions : undefined,
        type: postType,
        templateType,
        templateData,
        courseLessons: Array.isArray(body.courseLessons) ? body.courseLessons : undefined,
      },
      Boolean(authUser.isAdmin)
    );

    if (!updated) {
      return NextResponse.json(
        { error: 'Essay not found or you do not own it.' },
        { status: 404 }
      );
    }

    const hydrated = await getPostByIdForViewer(updated.id, authUser.id);
    return NextResponse.json({ post: hydrated ?? updated });
  } catch (error) {
    console.error('PATCH /api/posts/[id] failed:', error);
    return NextResponse.json({ error: 'Unable to update essay.' }, { status: 500 });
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
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
  }

  try {
    const existingPost = await getPostByIdForViewer(postId, authUser.id);
    const ok = await deleteBlogPost(postId, authUser.id, Boolean(authUser.isAdmin));
    if (!ok) {
      return NextResponse.json(
        { error: 'Essay not found or you do not own it.' },
        { status: 404 }
      );
    }

    if (existingPost) {
      const td = existingPost.templateData || {};
      const mediaUrls = [
        existingPost.coverImage,
        ...(td.media || []).map((m) => m.url),
        ...(td.audios || []).map((a) => a.url),
        ...(td.documents || []).map((d) => d.url),
        ...(td.comparison || []).map((c) => c.imageUrl),
        ...(td.products || []).map((p) => p.imageUrl),
      ].filter((u): u is string => Boolean(u && u.trim()));

      for (const u of new Set(mediaUrls)) {
        await deleteManagedMediaByUrl(
          u,
          authUser.isAdmin ? undefined : authUser.id
        ).catch(() => {});
      }
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/posts/[id] failed:', error);
    return NextResponse.json({ error: 'Unable to delete essay.' }, { status: 500 });
  }
}
