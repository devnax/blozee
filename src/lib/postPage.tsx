import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import PostReaderClient from '@/components/PostReaderClient';
import { getPostPageBundle } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';
import type { PostType } from '@/lib/constants';
import { getPostPath, normalizePostType } from '@/lib/sanitize';

const getCachedAuthUser = cache(async () =>
  getAuthUserFromRequest().catch(() => null)
);

const getCachedPostBundle = cache(async (slug: string, viewerId: number | null) =>
  getPostPageBundle(slug, viewerId).catch(() => null)
);

export async function generatePostPageMetadata(slug: string): Promise<Metadata> {
  const authUser = await getCachedAuthUser();
  const bundle = await getCachedPostBundle(slug, authUser?.id ?? null);
  const post = bundle?.post;
  if (!post) {
    return {
      title: 'Post Not Found · blozee',
    };
  }

  const pageTitle = post.title.trim() || `${post.authorName}'s Post`;
  const description =
    post.subtitle || post.excerpt || `${post.category} post by ${post.authorName}`;
  return {
    title: `${pageTitle} · blozee`,
    description,
    openGraph: {
      title: pageTitle,
      description,
      type: 'article',
      ...(post.coverImage && post.coverImage.startsWith('http')
        ? { images: [post.coverImage] }
        : {}),
    },
  };
}

export async function renderPostPage(
  slug: string,
  expectedType?: PostType
) {
  const authUser = await getCachedAuthUser();
  const bundle = await getCachedPostBundle(slug, authUser?.id ?? null);

  if (!bundle) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-24 text-center">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-10">
          <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50 mb-3">
            Not found
          </h1>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Feed
          </Link>
        </div>
      </div>
    );
  }

  const { post, highlightedContentHtml, authorProfile, authorPosts, relatedPosts, comments } =
    bundle;

  const canonicalType = normalizePostType(post.type, post.templateType);
  const canonicalPath = getPostPath(post);

  if (
    expectedType !== canonicalType ||
    (/^\d+$/.test(slug) && post.slug && post.slug !== slug)
  ) {
    permanentRedirect(canonicalPath);
  }

  return (
    <PostReaderClient
      initialPost={post}
      highlightedContentHtml={highlightedContentHtml}
      initialAuthorProfile={authorProfile}
      initialAuthorPosts={authorPosts}
      initialRelatedPosts={relatedPosts}
      initialComments={comments}
    />
  );
}
