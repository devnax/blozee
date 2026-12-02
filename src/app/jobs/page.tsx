import TypeFeedClient from '@/components/TypeFeedClient';
import { listPublishedPostsFeed } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function JobsPage() {
  const authUser = await getAuthUserFromRequest().catch(() => null);
  const data = await listPublishedPostsFeed({
    type: 'job',
    sort: 'latest',
    viewerId: authUser?.id ?? null,
    limit: 12,
    offset: 0,
  });

  return (
    <TypeFeedClient
      feedType="job"
      initialPosts={data.posts}
      initialTotal={data.total}
      initialHasMore={data.hasMore}
    />
  );
}
