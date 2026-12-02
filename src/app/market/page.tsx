import TypeFeedClient from '@/components/TypeFeedClient';
import { listPublishedPostsFeed } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function MarketPage() {
  const authUser = await getAuthUserFromRequest().catch(() => null);
  const data = await listPublishedPostsFeed({
    type: 'product',
    sort: 'latest',
    viewerId: authUser?.id ?? null,
    limit: 12,
    offset: 0,
  });

  return (
    <TypeFeedClient
      feedType="product"
      initialPosts={data.posts}
      initialTotal={data.total}
      initialHasMore={data.hasMore}
    />
  );
}
