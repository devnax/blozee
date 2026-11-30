import HomeFeedServer, { type HomeFeedSearchParams } from '@/components/HomeFeedServer';

export const dynamic = 'force-dynamic';

export default async function TrendFeedPage({
  searchParams,
}: {
  searchParams: Promise<HomeFeedSearchParams>;
}) {
  return <HomeFeedServer searchParams={searchParams} defaultTab="trend" />;
}
