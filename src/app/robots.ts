import type { MetadataRoute } from 'next';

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

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/auth',
          '/settings',
          '/write',
          '/edit/',
          '/profile',
          '/analytics',
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
