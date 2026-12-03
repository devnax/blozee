import { NextRequest, NextResponse } from 'next/server';
import {
  createBlogPost,
  getPostByIdForViewer,
  listAuthorPosts,
  listLikedPosts,
  listPublishedPostsFeed,
  listRepostedPosts,
  listSavedPosts,
  listUserAppliedJobs,
  listUserCourses,
  seedStarterPostsForAuthor,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { BLOG_CATEGORIES, VALIDATION_LIMITS, type BlogCategory, type PostType } from '@/lib/constants';
import { renderPostContentToHtml } from '@/lib/markdown';
import {
  buildExcerpt,
  extractHashtagsFromText,
  extractMentionsFromText,
  normalizeAllowedUserIds,
  normalizeImageReference,
  normalizePostType,
  normalizeTemplateType,
  normalizeVisibility,
  sanitizeHtml,
  sanitizeTemplateData,
  stripHtmlToText,
} from '@/lib/sanitize';
import type { CourseLessonItem, PostTemplateData } from '@/lib/types';

function deriveHeadingOrFirstLine(rawHtml: string): string {
  const withBreaks = rawHtml
    .replace(/<\/(h[1-6]|p|div|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const firstLine = withBreaks
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find((line) => line.length >= 2);
  return (firstLine || '').slice(0, VALIDATION_LIMITS.TITLE_MAX);
}

function hasPostTemplateAttachments(templateData: PostTemplateData): boolean {
  return Boolean(
    (templateData.media?.length ?? 0) > 0 ||
      templateData.audio?.url ||
      (templateData.audios?.length ?? 0) > 0 ||
      (templateData.documents?.length ?? 0) > 0 ||
      (templateData.pollOptions?.length ?? 0) >= 2 ||
      (templateData.chart && templateData.chart.labels.length >= 2) ||
      (templateData.quiz && templateData.quiz.questions.length > 0) ||
      (templateData.qaItems?.length ?? 0) > 0 ||
      (templateData.comparison?.length ?? 0) >= 2
  );
}

function deriveTitleAndHtmlForTemplate(
  rawTitle: string,
  rawHtml: string,
  templateType: ReturnType<typeof normalizeTemplateType>,
  templateData: PostTemplateData
): { title: string; contentHtml: string; error?: string } {
  const cleanText = stripHtmlToText(rawHtml);
  const headingLine = deriveHeadingOrFirstLine(rawHtml);
  const isNormalFeedTemplate = templateType === 'post' || templateType === 'text';
  let title =
    rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX) ||
    (isNormalFeedTemplate || templateType === 'product' ? '' : headingLine);
  let contentHtml = rawHtml;

  if (templateType === 'product') {
    if ((templateData.products?.length ?? 0) < 1) {
      return { title, contentHtml, error: 'Add at least 1 product to publish a product post.' };
    }
    if (!cleanText) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  } else if (templateType === 'jobs') {
    if (!templateData.job?.jobTitle) {
      return { title, contentHtml, error: 'Job title is required for a job post.' };
    }
    if (!title) {
      title = templateData.job.jobTitle.slice(0, VALIDATION_LIMITS.TITLE_MAX);
    }
    if (!cleanText) {
      contentHtml = '';
    }
  } else if (templateType === 'course') {
    if (!title) {
      return { title, contentHtml, error: 'Course title is required.' };
    }
    if (!cleanText) {
      const overviewText = templateData.courseOverview?.bodyText?.trim() || '';
      contentHtml = overviewText ? `<p>${overviewText}</p>` : '';
    }
  } else if (templateType === 'poll') {
    if ((templateData.pollOptions?.length ?? 0) < 2) {
      return {
        title,
        contentHtml,
        error: 'Polls require at least 2 options.',
      };
    }
    if (!cleanText) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  } else if (templateType === 'carousel') {
    if ((templateData.slides?.length ?? 0) < 1) {
      return {
        title,
        contentHtml,
        error: 'Carousel posts require at least 1 slide image.',
      };
    }
    if (!cleanText) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  } else if (templateType === 'gallery') {
    if ((templateData.images?.length ?? 0) < 1) {
      return {
        title,
        contentHtml,
        error: 'Gallery posts require at least 1 photo.',
      };
    }
    if (!cleanText) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  } else if (templateType === 'quote') {
    if (!templateData.quoteText) {
      return { title, contentHtml, error: 'Quote posts require quote text.' };
    }
    if (!cleanText) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  } else {
    // 'post' | 'text' | 'article'
    const hasAttach = hasPostTemplateAttachments(templateData);
    if ((!contentHtml || cleanText.length < 1) && !hasAttach) {
      return { title, contentHtml, error: 'Post content cannot be empty.' };
    }
    if (templateType === 'article' && !title && cleanText) {
      title = cleanText.split(/[.!?\n]/)[0].trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
    }
    if (!cleanText && hasAttach) {
      title = rawTitle.trim().slice(0, VALIDATION_LIMITS.TITLE_MAX);
      contentHtml = '';
    }
  }

  return { title, contentHtml };
}

export async function GET(request: NextRequest) {
  try {
    const authUser = await getAuthUserFromRequest(request);
    const mine = request.nextUrl.searchParams.get('mine') === '1';
    const saved = request.nextUrl.searchParams.get('saved') === '1';
    const liked = request.nextUrl.searchParams.get('liked') === '1';
    const reposted = request.nextUrl.searchParams.get('reposted') === '1';
    const appliedJobs = request.nextUrl.searchParams.get('appliedJobs') === '1';
    const myCourses = request.nextUrl.searchParams.get('myCourses') === '1';

    if (appliedJobs) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const applications = await listUserAppliedJobs(authUser.id);
      return NextResponse.json({ applications });
    }

    if (myCourses) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const courses = await listUserCourses(authUser.id);
      return NextResponse.json(courses);
    }

    if (mine) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const authorPosts = await listAuthorPosts(authUser.id);
      return NextResponse.json({ posts: authorPosts });
    }

    if (saved) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const savedList = await listSavedPosts(authUser.id);
      return NextResponse.json({ posts: savedList });
    }

    if (liked) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const likedList = await listLikedPosts(authUser.id);
      return NextResponse.json({ posts: likedList });
    }

    if (reposted) {
      if (!authUser) {
        return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
      }
      const repostedList = await listRepostedPosts(authUser.id, authUser.id);
      return NextResponse.json({ posts: repostedList });
    }

    const category = request.nextUrl.searchParams.get('category') || 'All';
    const rawType = request.nextUrl.searchParams.get('type') || '';
    const postType: 'all' | PostType =
      rawType === 'feed' ||
      rawType === 'article' ||
      rawType === 'job' ||
      rawType === 'course' ||
      rawType === 'product'
        ? rawType
        : rawType === 'post'
          ? 'feed'
          : 'all';
    const tag = request.nextUrl.searchParams.get('tag') || '';
    const search = request.nextUrl.searchParams.get('search') || '';
    const rawSort = request.nextUrl.searchParams.get('sort');
    const sort =
      rawSort === 'latest'
        ? 'latest'
        : rawSort === 'trending'
          ? 'trending'
          : rawSort === 'following'
            ? 'following'
            : 'hot';
    const limitParam = Number(request.nextUrl.searchParams.get('limit') || '0');
    const offsetParam = Number(request.nextUrl.searchParams.get('offset') || '0');

    const result = await listPublishedPostsFeed({
      category,
      type: postType,
      tag,
      search,
      sort,
      viewerId: authUser?.id ?? null,
      limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
      offset: Number.isFinite(offsetParam) && offsetParam > 0 ? offsetParam : 0,
    });
    return NextResponse.json(result, {
      headers: authUser
        ? { 'Cache-Control': 'private, no-store' }
        : { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
    });
  } catch (error) {
    console.error('GET /api/posts failed:', error);
    return NextResponse.json(
      { error: 'Unable to load blog posts.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }
  if (!authUser.emailVerified) {
    return NextResponse.json(
      { error: 'Please verify your email address before publishing.' },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      action?: string;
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
      courseLessons?: CourseLessonItem[];
    };

    if (body.action === 'seed') {
      const count = await seedStarterPostsForAuthor(authUser.id);
      return NextResponse.json({ seeded: count }, { status: 201 });
    }

    const templateType = normalizeTemplateType(body.templateType);
    const postType = normalizePostType(body.type, templateType);
    const templateData = sanitizeTemplateData(templateType, body.templateData);
    const subtitle = (body.subtitle || '').trim().slice(0, VALIDATION_LIMITS.SUBTITLE_MAX);
    const contentType = body.contentType === 'markdown' ? 'markdown' : 'text';
    const hasRawContent = typeof body.content === 'string';
    const rawContent = hasRawContent ? body.content! : '';
    const sanitizedHtml = rawContent.trim()
      ? renderPostContentToHtml(rawContent, contentType)
      : sanitizeHtml(body.contentHtml || '');
    const derived = deriveTitleAndHtmlForTemplate(
      body.title || '',
      sanitizedHtml,
      templateType,
      templateData
    );

    if (derived.error) {
      return NextResponse.json({ error: derived.error }, { status: 400 });
    }

    let coverImage = normalizeImageReference(body.coverImage);
    if (!coverImage && templateType === 'carousel' && templateData.slides?.[0]?.imageUrl) {
      coverImage = templateData.slides[0].imageUrl;
    } else if (!coverImage && templateType === 'gallery' && templateData.images?.[0]?.imageUrl) {
      coverImage = templateData.images[0].imageUrl;
    } else if (!coverImage && templateType === 'product' && templateData.products?.[0]?.imageUrl) {
      coverImage = templateData.products[0].imageUrl;
    }

    const isInlineTemplate =
      templateType === 'post' || templateType === 'text' || templateType === 'product';
    const category = (BLOG_CATEGORIES as readonly string[]).includes(body.category || '')
      ? (body.category as BlogCategory)
      : isInlineTemplate
        ? ''
        : 'Essays';

    const plainText = stripHtmlToText(derived.contentHtml);
    const extractedTags = extractHashtagsFromText(plainText);
    const mergedTags = Array.from(
      new Set([
        ...(Array.isArray(body.tags)
          ? body.tags
              .map((t) =>
                String(t).trim().replace(/^#+/, '').toLowerCase().slice(0, VALIDATION_LIMITS.TAG_MAX_LENGTH)
              )
              .filter(Boolean)
          : []),
        ...extractedTags,
      ])
    ).slice(0, VALIDATION_LIMITS.TAG_MAX_COUNT);

    const mergedMentions = Array.from(
      new Set([
        ...(Array.isArray(body.mentions) ? body.mentions.map((m) => String(m).toLowerCase()) : []),
        ...extractMentionsFromText(plainText),
      ])
    ).slice(0, 20);

    const status = body.status === 'draft' ? 'draft' : 'published';
    const visibility = normalizeVisibility(body.visibility);
    const allowedUserIds = normalizeAllowedUserIds(body.allowedUserIds);
    let scheduledAt: Date | null = null;
    if (body.scheduledAt) {
      const parsed = new Date(body.scheduledAt);
      if (!Number.isNaN(parsed.getTime())) {
        scheduledAt = parsed;
      }
    }

    const created = await createBlogPost({
      authorId: authUser.id,
      title: derived.title,
      subtitle,
      contentType,
      content: hasRawContent ? rawContent : derived.contentHtml,
      contentHtml: derived.contentHtml,
      excerpt: isInlineTemplate ? '' : buildExcerpt(subtitle, derived.contentHtml),
      coverImage,
      category,
      tags: mergedTags,
      status,
      visibility,
      allowedUserIds,
      scheduledAt,
      mentions: mergedMentions,
      type: postType,
      templateType,
      templateData,
      courseLessons: Array.isArray(body.courseLessons) ? body.courseLessons : undefined,
    });

    const hydrated = await getPostByIdForViewer(created.id, authUser.id);
    return NextResponse.json({ post: hydrated ?? created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/posts failed:', error);
    return NextResponse.json(
      { error: 'Unable to save post.' },
      { status: 500 }
    );
  }
}
