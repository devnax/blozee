import { redirect } from 'next/navigation';
import ReelsPlayerModal from '@/components/ReelsPlayerModal';
import { getPostSlugById } from '@/db/queries.ts';

export const dynamic = 'force-dynamic';

interface RouteProps {
  params: Promise<{ slug: string }>;
}

export default async function ReelDetailPage({ params }: RouteProps) {
  const { slug } = await params;
  const trimmed = decodeURIComponent(slug || '').trim();

  if (/^\d+$/.test(trimmed)) {
    const postId = Number(trimmed);
    const canonicalSlug = await getPostSlugById(postId);
    if (canonicalSlug && canonicalSlug !== trimmed) {
      redirect(`/reels/${encodeURIComponent(canonicalSlug)}`);
    }
    return <ReelsPlayerModal open initialPostId={postId} />;
  }

  return <ReelsPlayerModal open initialPostSlug={trimmed} />;
}
