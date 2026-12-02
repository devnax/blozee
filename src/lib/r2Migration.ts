import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { invalidatePublicPostCaches } from '@/db/queries.ts';
import { postMetas, posts, postTags, users } from '@/db/schema.ts';
import {
  BLOG_CATEGORIES,
  LOCAL_ASSET_R2_KEYS,
  type BlogCategory,
} from './constants';
import {
  detectImageContentType,
  putDeterministicObjectToR2,
  type R2VerificationResult,
  verifyR2Connection,
} from './r2';

export interface R2ImageAuditSummary {
  verification: R2VerificationResult;
  localAssetsTotal: number;
  usersTotal: number;
  usersWithLocalOrBase64Images: number;
  usersWithR2Images: number;
  usersWithSvgAvatars: number;
  postsTotal: number;
  postsWithLocalOrBase64Covers: number;
  postsWithInlineLocalOrBase64Images: number;
  postsWithR2Covers: number;
  categoryBreakdown: Record<string, number>;
}

export interface R2MigrationReport {
  ok: boolean;
  verification: R2VerificationResult;
  usedMediaBaseUrl: string;
  warning?: string;
  localAssetsTotal: number;
  localAssetsUploaded: number;
  localAssetsAlreadyInR2: number;
  usersScanned: number;
  usersUpdated: number;
  userPhotosMigrated: number;
  userBannersMigrated: number;
  postsScanned: number;
  postsUpdated: number;
  postCoversMigrated: number;
  inlineImagesMigrated: number;
  svgAvatarsPreserved: number;
}

export interface CategoryMigrationReport {
  postsScanned: number;
  postsUpdated: number;
  changes: Array<{
    postId: number;
    title: string;
    fromCategory: string;
    toCategory: BlogCategory;
  }>;
  categoryBreakdown: Record<string, number>;
}

const DATA_IMAGE_REGEX =
  /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

function isR2ManagedUrl(url: string, publicBaseUrl: string | null): boolean {
  if (!url) return false;
  if (url.startsWith('/api/media/')) return true;
  if (publicBaseUrl && url.startsWith(publicBaseUrl.replace(/\/$/, '') + '/')) {
    return true;
  }
  return false;
}

function isLocalStaticAssetUrl(url: string): boolean {
  return url.startsWith('/images/') || url.startsWith('/assets/');
}

function isBase64RasterImageUrl(url: string): boolean {
  return DATA_IMAGE_REGEX.test(url.trim());
}

function sha256Short(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);
}

async function readLocalPublicFileBytes(
  localPath: string,
  appBaseUrl?: string
): Promise<Uint8Array | null> {
  const normalized = localPath.split('?')[0].split('#')[0].trim();
  if (!normalized.startsWith('/')) return null;

  const publicRoot = path.resolve(process.cwd(), 'public');
  const resolved = path.resolve(publicRoot, normalized.replace(/^\/+/, ''));
  if (!resolved.startsWith(publicRoot + path.sep)) {
    return null;
  }

  try {
    const buf = await fs.readFile(resolved);
    return new Uint8Array(buf);
  } catch {
    if (appBaseUrl && /^https?:\/\//i.test(appBaseUrl)) {
      try {
        const res = await fetch(`${appBaseUrl.replace(/\/$/, '')}${normalized}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          return new Uint8Array(await res.arrayBuffer());
        }
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildTargetR2Url(key: string, targetBaseUrl: string): string {
  const cleanBase = targetBaseUrl.replace(/\/$/, '');
  return `${cleanBase}/${key}`;
}

export async function auditR2AndImages(): Promise<R2ImageAuditSummary> {
  const verification = await verifyR2Connection();
  const publicBase = verification.config.publicBaseUrl;

  const [allUsers, rawPosts, postMetaRows] = await Promise.all([
    db
      .select({
        id: users.id,
        photoUrl: users.photoUrl,
        bannerUrl: users.bannerUrl,
      })
      .from(users),
    db
      .select({
        id: posts.id,
        content: posts.content,
      })
      .from(posts),
    db
      .select({
        postId: postMetas.postId,
        metaKey: postMetas.metaKey,
        metaValue: postMetas.metaValue,
      })
      .from(postMetas)
      .where(inArray(postMetas.metaKey, ['coverImage', 'category'])),
  ]);

  const coverByPost = new Map<number, string>();
  const categoryByPost = new Map<number, string>();
  for (const m of postMetaRows) {
    if (m.metaKey === 'coverImage') coverByPost.set(m.postId, m.metaValue);
    if (m.metaKey === 'category') categoryByPost.set(m.postId, m.metaValue);
  }
  const allPosts = rawPosts.map((p) => ({
    id: p.id,
    content: p.content,
    coverImage: coverByPost.get(p.id) ?? '',
    category: categoryByPost.get(p.id) ?? '',
  }));

  let usersWithLocalOrBase64Images = 0;
  let usersWithR2Images = 0;
  let usersWithSvgAvatars = 0;

  for (const u of allUsers) {
    const p = (u.photoUrl || '').trim();
    const b = (u.bannerUrl || '').trim();
    if (
      isLocalStaticAssetUrl(p) ||
      isBase64RasterImageUrl(p) ||
      isLocalStaticAssetUrl(b) ||
      isBase64RasterImageUrl(b)
    ) {
      usersWithLocalOrBase64Images++;
    }
    if (isR2ManagedUrl(p, publicBase) || isR2ManagedUrl(b, publicBase)) {
      usersWithR2Images++;
    }
    if (p.startsWith('data:image/svg+xml;')) {
      usersWithSvgAvatars++;
    }
  }

  let postsWithLocalOrBase64Covers = 0;
  let postsWithInlineLocalOrBase64Images = 0;
  let postsWithR2Covers = 0;
  const categoryBreakdown: Record<string, number> = {};

  for (const post of allPosts) {
    categoryBreakdown[post.category] = (categoryBreakdown[post.category] || 0) + 1;
    const c = (post.coverImage || '').trim();
    if (isLocalStaticAssetUrl(c) || isBase64RasterImageUrl(c)) {
      postsWithLocalOrBase64Covers++;
    } else if (isR2ManagedUrl(c, publicBase)) {
      postsWithR2Covers++;
    }

    const htmlMatches = (post.content || '').matchAll(
      /<img\b[^>]*\bsrc=(["'])([^"']+)\1/gi
    );
    for (const m of htmlMatches) {
      const src = (m[2] || '').trim();
      if (isLocalStaticAssetUrl(src) || isBase64RasterImageUrl(src)) {
        postsWithInlineLocalOrBase64Images++;
        break;
      }
    }
  }

  return {
    verification,
    localAssetsTotal: Object.keys(LOCAL_ASSET_R2_KEYS).length,
    usersTotal: allUsers.length,
    usersWithLocalOrBase64Images,
    usersWithR2Images,
    usersWithSvgAvatars,
    postsTotal: allPosts.length,
    postsWithLocalOrBase64Covers,
    postsWithInlineLocalOrBase64Images,
    postsWithR2Covers,
    categoryBreakdown,
  };
}

export async function migrateAllImagesToR2(options?: {
  appBaseUrl?: string;
  skipIfExists?: boolean;
}): Promise<R2MigrationReport> {
  const verification = await verifyR2Connection();
  if (!verification.ok || !verification.writeOk || !verification.readOk) {
    return {
      ok: false,
      verification,
      usedMediaBaseUrl: '/api/media',
      warning: verification.error || 'R2 connection check failed.',
      localAssetsTotal: Object.keys(LOCAL_ASSET_R2_KEYS).length,
      localAssetsUploaded: 0,
      localAssetsAlreadyInR2: 0,
      usersScanned: 0,
      usersUpdated: 0,
      userPhotosMigrated: 0,
      userBannersMigrated: 0,
      postsScanned: 0,
      postsUpdated: 0,
      postCoversMigrated: 0,
      inlineImagesMigrated: 0,
      svgAvatarsPreserved: 0,
    };
  }

  const usePublicCdn =
    Boolean(verification.config.publicBaseUrl) && verification.publicUrlOk === true;
  const usedMediaBaseUrl = usePublicCdn
    ? verification.config.publicBaseUrl!
    : '/api/media';
  const warning =
    verification.config.publicBaseUrl && verification.publicUrlOk === false
      ? `R2_PUBLIC_URL returned HTTP ${verification.publicUrlStatus ?? 'error'} on public fetch; migrated URLs use /api/media/* proxy until public bucket access is enabled.`
      : undefined;

  const skipIfExists = options?.skipIfExists ?? true;
  const urlMap = new Map<string, string>();

  let localAssetsUploaded = 0;
  let localAssetsAlreadyInR2 = 0;

  // 1. Migrate all static public assets into deterministic R2 keys
  for (const [localPath, r2Key] of Object.entries(LOCAL_ASSET_R2_KEYS)) {
    const bytes = await readLocalPublicFileBytes(localPath, options?.appBaseUrl);
    if (!bytes) continue;
    const detected = detectImageContentType(bytes);
    if (!detected) continue;

    const putRes = await putDeterministicObjectToR2({
      key: r2Key,
      bytes,
      contentType: detected.contentType,
      skipIfExists,
    });
    if (putRes.uploaded) localAssetsUploaded++;
    else localAssetsAlreadyInR2++;

    urlMap.set(localPath, buildTargetR2Url(r2Key, usedMediaBaseUrl));
  }

  async function migrateImageSource(
    rawSrc: string,
    folder: 'avatars' | 'banners' | 'covers' | 'inline',
    idPrefix: string
  ): Promise<string | null> {
    const trimmed = (rawSrc || '').trim();
    if (!trimmed) return null;

    const mapped = urlMap.get(trimmed);
    if (mapped) return mapped;

    // Normalize existing /api/media/<key> or R2_PUBLIC_URL/<key> if needed
    if (trimmed.startsWith('/api/media/')) {
      const key = trimmed.slice('/api/media/'.length);
      const target = buildTargetR2Url(key, usedMediaBaseUrl);
      return target !== trimmed ? target : null;
    }
    if (
      verification.config.publicBaseUrl &&
      trimmed.startsWith(verification.config.publicBaseUrl + '/') &&
      !usePublicCdn
    ) {
      const key = trimmed.slice((verification.config.publicBaseUrl + '/').length);
      return `/api/media/${key}`;
    }

    // Local path not in static preset map
    if (isLocalStaticAssetUrl(trimmed)) {
      const bytes = await readLocalPublicFileBytes(trimmed, options?.appBaseUrl);
      if (!bytes) return null;
      const detected = detectImageContentType(bytes);
      if (!detected) return null;
      const key = `${folder}/migrated-${sha256Short(bytes)}.${detected.ext}`;
      await putDeterministicObjectToR2({
        key,
        bytes,
        contentType: detected.contentType,
        skipIfExists,
      });
      const finalUrl = buildTargetR2Url(key, usedMediaBaseUrl);
      urlMap.set(trimmed, finalUrl);
      return finalUrl;
    }

    // Legacy Base64 raster image data URI
    const base64Match = DATA_IMAGE_REGEX.exec(trimmed);
    if (base64Match) {
      const base64Payload = base64Match[2].replace(/\s+/g, '');
      const buf = Buffer.from(base64Payload, 'base64');
      const bytes = new Uint8Array(buf);
      const detected = detectImageContentType(bytes);
      if (!detected) return null;
      const key = `${folder}/${idPrefix}-${sha256Short(bytes)}.${detected.ext}`;
      await putDeterministicObjectToR2({
        key,
        bytes,
        contentType: detected.contentType,
        skipIfExists,
      });
      const finalUrl = buildTargetR2Url(key, usedMediaBaseUrl);
      urlMap.set(trimmed, finalUrl);
      return finalUrl;
    }

    return null;
  }

  // 2. Migrate user avatars & banners
  const allUsers = await db
    .select({
      id: users.id,
      photoUrl: users.photoUrl,
      bannerUrl: users.bannerUrl,
    })
    .from(users);

  let usersUpdated = 0;
  let userPhotosMigrated = 0;
  let userBannersMigrated = 0;
  let svgAvatarsPreserved = 0;

  for (const userRow of allUsers) {
    const updates: { photoUrl?: string; bannerUrl?: string } = {};
    const currentPhoto = (userRow.photoUrl || '').trim();
    const currentBanner = (userRow.bannerUrl || '').trim();

    if (currentPhoto.startsWith('data:image/svg+xml;')) {
      svgAvatarsPreserved++;
    } else if (currentPhoto) {
      const nextPhoto = await migrateImageSource(
        currentPhoto,
        'avatars',
        `u${userRow.id}`
      );
      if (nextPhoto && nextPhoto !== currentPhoto) {
        updates.photoUrl = nextPhoto;
        userPhotosMigrated++;
      }
    }

    if (currentBanner) {
      const nextBanner = await migrateImageSource(
        currentBanner,
        'banners',
        `u${userRow.id}`
      );
      if (nextBanner && nextBanner !== currentBanner) {
        updates.bannerUrl = nextBanner;
        userBannersMigrated++;
      }
    }

    if (updates.photoUrl !== undefined || updates.bannerUrl !== undefined) {
      await db
        .update(users)
        .set({ ...updates, updatedAt: new Date() })
        .where(eq(users.id, userRow.id));
      usersUpdated++;
    }
  }

  // 3. Migrate post covers and inline <img> sources
  const [rawMigrationPosts, coverMetaRows] = await Promise.all([
    db
      .select({
        id: posts.id,
        content: posts.content,
      })
      .from(posts),
    db
      .select({
        postId: postMetas.postId,
        metaValue: postMetas.metaValue,
      })
      .from(postMetas)
      .where(eq(postMetas.metaKey, 'coverImage')),
  ]);
  const coverMap = new Map(coverMetaRows.map((m) => [m.postId, m.metaValue]));

  let postsUpdated = 0;
  let postCoversMigrated = 0;
  let inlineImagesMigrated = 0;

  for (const postRow of rawMigrationPosts) {
    let nextContent: string | undefined;
    let coverUpdated = false;
    const currentCover = (coverMap.get(postRow.id) || '').trim();

    if (currentCover) {
      const nextCover = await migrateImageSource(
        currentCover,
        'covers',
        `p${postRow.id}`
      );
      if (nextCover && nextCover !== currentCover) {
        await db
          .insert(postMetas)
          .values({
            postId: postRow.id,
            metaKey: 'coverImage',
            metaValue: nextCover,
          })
          .onConflictDoUpdate({
            target: [postMetas.postId, postMetas.metaKey],
            set: { metaValue: nextCover, updatedAt: new Date() },
          });
        postCoversMigrated++;
        coverUpdated = true;
      }
    }

    const html = postRow.content || '';
    if (html.includes('<img')) {
      const matches = [...html.matchAll(/(<img\b[^>]*\bsrc=)(["'])([^"']+)\2/gi)];
      if (matches.length > 0) {
        let nextHtml = html;
        let htmlChanged = false;
        for (const m of matches) {
          const fullSrc = (m[3] || '').trim();
          const migrated = await migrateImageSource(fullSrc, 'inline', `p${postRow.id}`);
          if (migrated && migrated !== fullSrc) {
            nextHtml = nextHtml.split(m[0]).join(`${m[1]}${m[2]}${migrated}${m[2]}`);
            inlineImagesMigrated++;
            htmlChanged = true;
          }
        }
        if (htmlChanged) {
          nextContent = nextHtml;
        }
      }
    }

    if (nextContent !== undefined) {
      await db
        .update(posts)
        .set({ content: nextContent, updatedAt: new Date() })
        .where(eq(posts.id, postRow.id));
    }
    if (coverUpdated || nextContent !== undefined) {
      postsUpdated++;
    }
  }

  invalidatePublicPostCaches();

  return {
    ok: true,
    verification,
    usedMediaBaseUrl,
    warning,
    localAssetsTotal: Object.keys(LOCAL_ASSET_R2_KEYS).length,
    localAssetsUploaded,
    localAssetsAlreadyInR2,
    usersScanned: allUsers.length,
    usersUpdated,
    userPhotosMigrated,
    userBannersMigrated,
    postsScanned: rawMigrationPosts.length,
    postsUpdated,
    postCoversMigrated,
    inlineImagesMigrated,
    svgAvatarsPreserved,
  };
}

const CATEGORY_KEYWORD_RULES: Array<{ category: BlogCategory; keywords: string[] }> = [
  {
    category: 'Technology',
    keywords: [
      'css-in-js',
      'oncss',
      'javascript',
      'typescript',
      'nextjs',
      'react',
      'frontend',
      'web-vitals',
      'layout shift',
      'web fonts',
      'totp',
      'two-factor',
      'mfa',
      'slug',
      'seo',
      'ai ',
      'artificial intelligence',
      'machine learning',
      'cloud',
      'software',
      'browser',
    ],
  },
  {
    category: 'Engineering',
    keywords: [
      'idempotency',
      'postgres',
      'postgresql',
      'sql',
      'indexing',
      'connection pooling',
      'edge workers',
      'serverless',
      'latency',
      'csrf',
      'authentication',
      'security',
      'permission',
      'postmortem',
      'incident',
      'distributed',
      'backend',
      'api',
      'architecture',
    ],
  },
  {
    category: 'Design',
    keywords: [
      'typography',
      'design-systems',
      'paper canvas',
      'dark-mode',
      'dark mode',
      'color contrast',
      'accessibility',
      'keyboard',
      'dropdown',
      'modal',
      'print periodical',
      'editorial',
      'ui',
      'ux',
      'layout',
    ],
  },
  {
    category: 'Architecture',
    keywords: [
      'timber',
      'concrete',
      'masonry',
      'courtyard',
      'urbanism',
      'building',
      'moisture',
      'acoustic',
      'spatial',
      'travertine',
    ],
  },
  {
    category: 'Science',
    keywords: [
      'reproducible',
      'lab pipeline',
      'passive cooling',
      'uncertainty interval',
      'statistics',
      'calibration',
      'sensor',
      'telemetry',
      'weather',
      'physics',
      'biology',
      'climate',
      'instrumentation',
      'optics',
    ],
  },
  {
    category: 'Business',
    keywords: [
      'design critique',
      'shipping',
      'product',
      'design-ops',
      'startup',
      'business',
      'revenue',
      'pricing',
      'strategy',
      'leadership',
      'management',
      'marketing',
      'economics',
    ],
  },
  {
    category: 'Productivity',
    keywords: [
      'notebook',
      'tactile',
      'afternoon focus',
      'deep work',
      'quiet workspace',
      'workspace',
      'habit',
      'workflow',
      'time management',
      'productivity',
    ],
  },
  {
    category: 'Culture',
    keywords: [
      'bookshop',
      'third space',
      'ceramic',
      'studio',
      'independent publication',
      'reader trust',
      'cities',
      'art',
      'music',
      'film',
      'history',
      'society',
    ],
  },
  {
    category: 'Lifestyle',
    keywords: [
      'travel',
      'wellness',
      'health',
      'fitness',
      'food',
      'cooking',
      'recipe',
      'home',
      'minimalist living',
      'mindfulness',
    ],
  },
  {
    category: 'Essays',
    keywords: [
      'editing your own drafts',
      'cutting fluff',
      'writing',
      'storytelling',
      'reflection',
      'opinion',
      'essay',
    ],
  },
];

export function classifyPostCategory(input: {
  title: string;
  subtitle?: string;
  tags?: string[];
  currentCategory?: string;
}): BlogCategory {
  const haystack = `${input.title} ${input.subtitle || ''} ${(input.tags || []).join(' ')}`.toLowerCase();

  // Architectural buildings take precedence over generic "architecture" software keyword
  if (
    /\b(timber|masonry|courtyard|historic|moisture|urbanism|building)\b/.test(
      haystack
    )
  ) {
    return 'Architecture';
  }

  let bestCategory: BlogCategory | null = null;
  let bestScore = 0;

  for (const rule of CATEGORY_KEYWORD_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (haystack.includes(kw)) {
        score += kw.includes(' ') || kw.includes('-') ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  if (bestCategory && bestScore >= 2) {
    return bestCategory;
  }

  if (
    input.currentCategory &&
    (BLOG_CATEGORIES as readonly string[]).includes(input.currentCategory)
  ) {
    return input.currentCategory as BlogCategory;
  }

  return 'Essays';
}

export async function reclassifyAllPostCategories(): Promise<CategoryMigrationReport> {
  const [rawPosts, allPostTags, metaRows] = await Promise.all([
    db.select({ id: posts.id }).from(posts),
    db.select({ postId: postTags.postId, tag: postTags.tag }).from(postTags),
    db
      .select({
        postId: postMetas.postId,
        metaKey: postMetas.metaKey,
        metaValue: postMetas.metaValue,
      })
      .from(postMetas)
      .where(inArray(postMetas.metaKey, ['title', 'subtitle', 'category'])),
  ]);

  const titleByPost = new Map<number, string>();
  const subtitleByPost = new Map<number, string>();
  const categoryByPost = new Map<number, string>();
  for (const m of metaRows) {
    if (m.metaKey === 'title') titleByPost.set(m.postId, m.metaValue);
    if (m.metaKey === 'subtitle') subtitleByPost.set(m.postId, m.metaValue);
    if (m.metaKey === 'category') categoryByPost.set(m.postId, m.metaValue);
  }
  const allPosts = rawPosts.map((p) => ({
    id: p.id,
    title: titleByPost.get(p.id) ?? '',
    subtitle: subtitleByPost.get(p.id) ?? '',
    category: categoryByPost.get(p.id) ?? '',
  }));

  const tagsByPostId = new Map<number, string[]>();
  for (const row of allPostTags) {
    const list = tagsByPostId.get(row.postId) || [];
    list.push(row.tag);
    tagsByPostId.set(row.postId, list);
  }

  const changes: CategoryMigrationReport['changes'] = [];
  const categoryBreakdown: Record<string, number> = {};
  for (const cat of BLOG_CATEGORIES) categoryBreakdown[cat] = 0;

  for (const post of allPosts) {
    const nextCategory = classifyPostCategory({
      title: post.title,
      subtitle: post.subtitle,
      tags: tagsByPostId.get(post.id) ?? [],
      currentCategory: post.category,
    });

    categoryBreakdown[nextCategory] = (categoryBreakdown[nextCategory] || 0) + 1;

    if (post.category !== nextCategory) {
      await db
        .insert(postMetas)
        .values({
          postId: post.id,
          metaKey: 'category',
          metaValue: nextCategory,
        })
        .onConflictDoUpdate({
          target: [postMetas.postId, postMetas.metaKey],
          set: { metaValue: nextCategory, updatedAt: new Date() },
        });

      changes.push({
        postId: post.id,
        title: post.title,
        fromCategory: post.category,
        toCategory: nextCategory,
      });
    }
  }

  invalidatePublicPostCaches();

  return {
    postsScanned: allPosts.length,
    postsUpdated: changes.length,
    changes,
    categoryBreakdown,
  };
}
