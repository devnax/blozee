import type { Metadata } from 'next';
import { generatePostPageMetadata, renderPostPage } from '@/lib/postPage';

export const dynamic = 'force-dynamic';

interface RouteProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  return generatePostPageMetadata(slug);
}

export default async function ArticlePostPage({ params }: RouteProps) {
  const { slug } = await params;
  return renderPostPage(slug, 'article');
}
