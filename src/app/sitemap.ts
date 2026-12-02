import type { MetadataRoute } from 'next';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { posts } from '@/db/schema.ts';
import { getPostPath } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

function getSiteUrl(): string {
  const candidate =
    process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || 'https://blozee.org';
  try {
    const parsed = new URL(candidate);
    return parsed.origin;
  } catch {
    return 'https://blozee.org';
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 1,
    },
    {
      url: `${siteUrl}/jobs`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${siteUrl}/courses`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${siteUrl}/market`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.7,
    },
  ];

  try {
    const publishedPosts = await db
      .select({
        id: posts.id,
        slug: posts.slug,
        type: posts.type,
        updatedAt: posts.updatedAt,
        publishedAt: posts.publishedAt,
      })
      .from(posts)
      .where(eq(posts.status, 'published'))
      .orderBy(desc(posts.publishedAt))
      .limit(5000);

    const postEntries: MetadataRoute.Sitemap = publishedPosts.map((post) => ({
      url: `${siteUrl}${getPostPath(post)}`,
      lastModified: post.updatedAt || post.publishedAt || now,
      changeFrequency: 'weekly',
      priority: 0.7,
    }));

    return [...staticEntries, ...postEntries];
  } catch (error) {
    console.warn('Sitemap dynamic post query skipped:', error);
    return staticEntries;
  }
}
