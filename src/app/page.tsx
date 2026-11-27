import { Suspense } from 'react';
import HomeFeedClient from '@/components/HomeFeedClient';
import { listPublishedPostsFeed, listTrendingWriters } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';
import HomeLoading from './loading';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<{
    tag?: string;
    search?: string;
    sort?: string;
    tab?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const tag = params.tag || '';
  const search = params.search || '';
  const tab = params.tab;
  const sortParam = params.sort;

  const activeTab: 'discover' | 'following' | 'newest' | 'trend' =
    tab === 'following' || sortParam === 'following'
      ? 'following'
      : tab === 'newest' || tab === 'latest' || sortParam === 'latest'
        ? 'newest'
        : tab === 'trend' || sortParam === 'trending'
          ? 'trend'
          : 'discover';

  const sort: 'hot' | 'latest' | 'trending' | 'following' =
    activeTab === 'following'
      ? 'following'
      : activeTab === 'newest'
        ? 'latest'
        : activeTab === 'trend'
          ? 'trending'
          : 'hot';

  const authUser = await getAuthUserFromRequest().catch(() => null);
  const viewerId = authUser?.id ?? null;

  const [feedData, trendingWriters] = await Promise.all([
    listPublishedPostsFeed({
      tag,
      search,
      sort,
      viewerId,
      limit: 12,
      offset: 0,
    }).catch(() => ({
      posts: [],
      total: 0,
      hasMore: false,
      categoryCounts: { All: 0 },
    })),
    listTrendingWriters(viewerId, 6).catch(() => []),
  ]);

  return (
    <Suspense fallback={<HomeLoading />}>
      <HomeFeedClient
        initialPosts={feedData.posts}
        initialTotal={feedData.total}
        initialHasMore={feedData.hasMore}
        initialTrendingWriters={trendingWriters}
        initialTag={tag}
        initialSearch={search}
        initialTab={activeTab}
        initialViewerId={viewerId}
      />
    </Suspense>
  );
}
