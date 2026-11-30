import HomeFeedServer, { type HomeFeedSearchParams } from '@/components/HomeFeedServer';

export const dynamic = 'force-dynamic';

export default async function FollowingFeedPage({
  searchParams,
}: {
  searchParams: Promise<HomeFeedSearchParams>;
}) {
  return <HomeFeedServer searchParams={searchParams} defaultTab="following" />;
}
