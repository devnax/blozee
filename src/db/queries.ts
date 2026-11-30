import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { getAdminEmail, hashToken, isAdminEmail } from '@/lib/auth';
import {
  BLOG_CATEGORIES,
  GENERATED_ASSETS,
  VALIDATION_LIMITS,
  resolveAssetToR2Url,
  type BlogCategory,
  type PostTemplateType,
  type PostType,
  type PostVisibility,
} from '@/lib/constants';
import { getR2ConfigStatus } from '@/lib/r2';
import { highlightHtmlCodeBlocks, markdownToHtml } from '@/lib/markdown';
import {
  getTodayDateKey,
  isValidUsername,
  normalizeAllowedUserIds,
  normalizePostType,
  normalizeSkills,
  normalizeTemplateType,
  normalizeUsername,
  normalizeVisibility,
  sanitizeHtml,
  sanitizeTemplateData,
  slugifyTitle,
  slugifyUsernameSeed,
} from '@/lib/sanitize';
import type {
  AdminActivityItem,
  AdminCommentRow,
  AdminDashboardBundle,
  AdminPostRow,
  AdminReportRow,
  AdminUserRow,
  AnalyticsSummary,
  AuthorPublicProfile,
  BlogPost,
  CategoryBreakdown,
  CourseLessonItem,
  DailyStatPoint,
  EmbeddedOriginalPost,
  FollowConnectionUser,
  PollVoteSummary,
  PostComment,
  PostTemplateData,
  SignupAlertLogItem,
  SignupAlertSettings,
  TrendingWriter,
  UserActivityItem,
  UserActivityType,
  UserNotification,
} from '@/lib/types';
import { db } from './index.ts';
import {
  adminSettings,
  authTokens,
  contentReports,
  courseLessons,
  courseTopics,
  dailyPostStats,
  jobApplications,
  notifications,
  postCharts,
  postComments,
  postCompares,
  postLikes,
  postMedias,
  postMentions,
  postMetas,
  postPollVotes,
  postPolls,
  postQas,
  postQuizes,
  postReposts,
  postTags,
  postViews,
  posts,
  savedPosts,
  signupAlertLogs,
  userActivities,
  userFollows,
  userMetas,
  userSkills,
  users,
} from './schema.ts';

function normalizeCategory(value: string): BlogCategory {
  return (BLOG_CATEGORIES as readonly string[]).includes(value)
    ? (value as BlogCategory)
    : 'Essays';
}

export interface PostPageBundle {
  post: BlogPost;
  highlightedContentHtml: string;
  authorProfile: AuthorPublicProfile | null;
  authorPosts: BlogPost[];
  relatedPosts: BlogPost[];
  comments: PostComment[];
}

interface CachedPostBundleBase {
  expiresAt: number;
  post: BlogPost;
  highlightedContentHtml: string;
  authorBase: Omit<AuthorPublicProfile, 'followedByMe'> | null;
  authorPosts: BlogPost[];
  relatedPosts: BlogPost[];
  comments: PostComment[];
}

interface CachedDefaultFeedBase {
  expiresAt: number;
  posts: BlogPost[];
  total: number;
  hasMore: boolean;
  categoryCounts: Record<string, number>;
}

const PUBLIC_CACHE_TTL_MS = 25_000;

declare global {
  var _userExtendedColsEnsured: boolean | undefined;
  var _userExtendedColsPromise: Promise<void> | undefined;
  var _categoryCountsCache: { expiresAt: number; data: Record<string, number> } | undefined;
  var _trendingPostsCache: { expiresAt: number; limit: number; data: BlogPost[] } | undefined;
  var _defaultFeedCache: CachedDefaultFeedBase | undefined;
  var _postBundleCache: Map<string, CachedPostBundleBase> | undefined;
}

function getPostBundleCacheMap(): Map<string, CachedPostBundleBase> {
  if (!global._postBundleCache) {
    global._postBundleCache = new Map();
  }
  return global._postBundleCache;
}

export function invalidatePublicPostCaches() {
  global._categoryCountsCache = undefined;
  global._trendingPostsCache = undefined;
  global._defaultFeedCache = undefined;
  global._postBundleCache?.clear();
}

async function ensureUserExtendedColumns() {
  if (global._userExtendedColsEnsured) return;
  if (global._userExtendedColsPromise) {
    return global._userExtendedColsPromise;
  }
  global._userExtendedColsPromise = (async () => {
    try {
      await db.execute(sql`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS username text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS banner_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS website_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS twitter_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS github_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS linkedin_url text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false;
        ALTER TABLE posts
          ADD COLUMN IF NOT EXISTS slug text NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public',
          ADD COLUMN IF NOT EXISTS allowed_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS scheduled_at timestamp,
          ADD COLUMN IF NOT EXISTS reposts_count integer NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'feed',
          ADD COLUMN IF NOT EXISTS template_type text NOT NULL DEFAULT 'text',
          ADD COLUMN IF NOT EXISTS repost_of_id integer REFERENCES posts(id) ON DELETE CASCADE;
        ALTER TABLE posts
          DROP COLUMN IF EXISTS template_data,
          DROP COLUMN IF EXISTS tags,
          DROP COLUMN IF EXISTS mentions;
        CREATE INDEX IF NOT EXISTS posts_status_published_at_idx ON posts (status, published_at DESC);
        CREATE INDEX IF NOT EXISTS posts_repost_of_id_idx ON posts (repost_of_id) WHERE repost_of_id IS NOT NULL;
        CREATE TABLE IF NOT EXISTS saved_posts (
          id serial PRIMARY KEY NOT NULL,
          post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS saved_posts_post_user_idx ON saved_posts (post_id, user_id);
        CREATE TABLE IF NOT EXISTS post_reposts (
          id serial PRIMARY KEY NOT NULL,
          post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS post_reposts_post_user_idx ON post_reposts (post_id, user_id);
        CREATE INDEX IF NOT EXISTS post_reposts_user_created_idx ON post_reposts (user_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS post_poll_votes (
          id serial PRIMARY KEY NOT NULL,
          post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          option_index integer NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS post_poll_votes_post_user_idx ON post_poll_votes (post_id, user_id);
        CREATE TABLE IF NOT EXISTS user_follows (
          id serial PRIMARY KEY NOT NULL,
          follower_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          following_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS user_follows_pair_idx ON user_follows (follower_id, following_id);
        CREATE TABLE IF NOT EXISTS admin_settings (
          id integer PRIMARY KEY NOT NULL,
          signup_email_alert_enabled boolean DEFAULT true NOT NULL,
          signup_alert_recipient text DEFAULT 'devnaxrul@gmail.com' NOT NULL,
          updated_at timestamp DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS signup_alert_logs (
          id serial PRIMARY KEY NOT NULL,
          new_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          new_user_email text NOT NULL,
          new_user_name text NOT NULL,
          auth_provider text DEFAULT 'email' NOT NULL,
          recipient_email text NOT NULL,
          delivery_status text NOT NULL,
          delivery_channel text DEFAULT 'none' NOT NULL,
          error_message text DEFAULT '' NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS content_reports (
          id serial PRIMARY KEY NOT NULL,
          reporter_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          target_type text NOT NULL,
          post_id integer REFERENCES posts(id) ON DELETE CASCADE,
          comment_id integer REFERENCES post_comments(id) ON DELETE CASCADE,
          reason text NOT NULL,
          details text DEFAULT '' NOT NULL,
          status text DEFAULT 'open' NOT NULL,
          admin_note text DEFAULT '' NOT NULL,
          resolved_by_id integer REFERENCES users(id) ON DELETE SET NULL,
          resolved_at timestamp,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS content_reports_status_created_idx ON content_reports (status, created_at DESC);
        ALTER TABLE post_comments
          ADD COLUMN IF NOT EXISTS parent_id integer REFERENCES post_comments(id) ON DELETE CASCADE;
        CREATE INDEX IF NOT EXISTS post_comments_post_parent_idx ON post_comments (post_id, parent_id, created_at);
        ALTER TABLE notifications
          ALTER COLUMN post_id DROP NOT NULL;
        CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx ON notifications (recipient_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS user_activities (
          id serial PRIMARY KEY NOT NULL,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          type text NOT NULL,
          query_text text DEFAULT '' NOT NULL,
          target_type text DEFAULT '' NOT NULL,
          target_id integer,
          target_slug text DEFAULT '' NOT NULL,
          target_title text DEFAULT '' NOT NULL,
          target_url text DEFAULT '' NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS user_activities_user_created_idx ON user_activities (user_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS course_lessons (
          id serial PRIMARY KEY NOT NULL,
          post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          title text NOT NULL,
          description text DEFAULT '' NOT NULL,
          position integer DEFAULT 0 NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS course_lessons_post_pos_idx ON course_lessons (post_id, position, id);
        CREATE TABLE IF NOT EXISTS course_topics (
          id serial PRIMARY KEY NOT NULL,
          lesson_id integer NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
          title text NOT NULL,
          content_html text DEFAULT '' NOT NULL,
          template_type text DEFAULT 'post' NOT NULL,
          template_data jsonb DEFAULT '{}'::jsonb NOT NULL,
          position integer DEFAULT 0 NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS course_topics_lesson_pos_idx ON course_topics (lesson_id, position, id);
        CREATE TABLE IF NOT EXISTS job_applications (
          id serial PRIMARY KEY NOT NULL,
          post_id integer NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          applicant_id integer REFERENCES users(id) ON DELETE SET NULL,
          full_name text NOT NULL,
          email text NOT NULL,
          portfolio_url text DEFAULT '' NOT NULL,
          resume_url text DEFAULT '' NOT NULL,
          cover_note text DEFAULT '' NOT NULL,
          status text DEFAULT 'submitted' NOT NULL,
          created_at timestamp DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS job_applications_post_email_idx ON job_applications (post_id, email);
        CREATE INDEX IF NOT EXISTS job_applications_post_idx ON job_applications (post_id, created_at);
      `);

      const missingSlugRows = await db
        .select({ id: posts.id, title: posts.title })
        .from(posts)
        .where(or(eq(posts.slug, ''), isNull(posts.slug)));

      if (missingSlugRows.length > 0) {
        const existingSlugsRes = await db
          .select({ slug: posts.slug })
          .from(posts)
          .where(ne(posts.slug, ''));
        const usedSlugs = new Set(existingSlugsRes.map((r) => r.slug));

        for (const row of missingSlugRows) {
          const base = slugifyTitle(row.title);
          let candidate = base;
          let counter = 2;
          while (usedSlugs.has(candidate)) {
            candidate = `${base}-${counter}`;
            counter += 1;
          }
          usedSlugs.add(candidate);
          await db.update(posts).set({ slug: candidate }).where(eq(posts.id, row.id));
        }
      }

      const missingUsernameRows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          email: users.email,
        })
        .from(users)
        .where(or(eq(users.username, ''), isNull(users.username)));

      if (missingUsernameRows.length > 0) {
        const existingUsernamesRes = await db
          .select({ username: users.username })
          .from(users)
          .where(ne(users.username, ''));
        const usedUsernames = new Set(
          existingUsernamesRes.map((r) => normalizeUsername(r.username))
        );

        for (const row of missingUsernameRows) {
          const emailLocal = row.email.split('@')[0] || '';
          const base = slugifyUsernameSeed(row.displayName || emailLocal);
          let candidate = base;
          let counter = 2;
          while (usedUsernames.has(candidate)) {
            candidate = `${base.slice(0, 24)}-${counter}`;
            counter += 1;
          }
          usedUsernames.add(candidate);
          await db
            .update(users)
            .set({ username: candidate })
            .where(eq(users.id, row.id));
        }
      }

      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS posts_slug_unique_idx ON posts (slug) WHERE slug <> '';
        CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique_idx ON users (LOWER(username)) WHERE username <> '';
      `);
      global._userExtendedColsEnsured = true;
    } catch (error) {
      console.warn('Skipping automatic schema check:', error);
      global._userExtendedColsEnsured = true;
    } finally {
      global._userExtendedColsPromise = undefined;
    }
  })();

  return global._userExtendedColsPromise;
}

export async function findUserByEmail(email: string) {
  try {
    await ensureUserExtendedColumns();
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return row ?? null;
  } catch (error) {
    console.error('Database query failed (findUserByEmail):', error);
    throw new Error('Unable to look up account.', { cause: error });
  }
}

export async function findUserById(userId: number) {
  try {
    await ensureUserExtendedColumns();
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ?? null;
  } catch (error) {
    console.error('Database query failed (findUserById):', error);
    throw new Error('Unable to load user profile.', { cause: error });
  }
}

export async function isUsernameAvailable(
  rawUsername: string,
  excludeUserId?: number
): Promise<boolean> {
  const normalized = normalizeUsername(rawUsername);
  if (!isValidUsername(normalized)) return false;

  const condition = excludeUserId
    ? and(sql`LOWER(${users.username}) = ${normalized}`, ne(users.id, excludeUserId))
    : sql`LOWER(${users.username}) = ${normalized}`;

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(condition)
    .limit(1);
  return !existing;
}

export async function generateUniqueUsername(
  seedSource: string,
  excludeUserId?: number
): Promise<string> {
  const base = slugifyUsernameSeed(seedSource);
  let candidate = base;
  let counter = 2;
  while (!(await isUsernameAvailable(candidate, excludeUserId))) {
    candidate = `${base.slice(0, 24)}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export async function registerEmailUser(input: {
  email: string;
  passwordHash: string;
  displayName: string;
  username?: string;
}) {
  try {
    await ensureUserExtendedColumns();
    let finalUsername = '';
    if (input.username !== undefined && input.username.trim() !== '') {
      const normalized = normalizeUsername(input.username);
      if (!isValidUsername(normalized)) {
        throw new Error('INVALID_USERNAME');
      }
      const available = await isUsernameAvailable(normalized);
      if (!available) {
        throw new Error('USERNAME_TAKEN');
      }
      finalUsername = normalized;
    } else {
      finalUsername = await generateUniqueUsername(
        input.displayName.trim() || input.email.split('@')[0] || 'writer'
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        username: finalUsername,
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        displayName: input.displayName.trim().slice(0, 80),
        authProvider: 'email',
        emailVerified: false,
      })
      .returning();
    return created;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'USERNAME_TAKEN' || error.message === 'INVALID_USERNAME')
    ) {
      throw error;
    }
    console.error('Database query failed (registerEmailUser):', error);
    throw new Error('Unable to create user account.', { cause: error });
  }
}

export async function upsertGoogleUserWithStatus(input: {
  email: string;
  displayName: string;
  photoUrl: string;
}): Promise<{ user: typeof users.$inferSelect; isNewUser: boolean }> {
  try {
    await ensureUserExtendedColumns();
    const normalizedEmail = input.email.trim().toLowerCase();
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing) {
      const ensuredUsername = existing.username
        ? existing.username
        : await generateUniqueUsername(
            existing.displayName || input.displayName || normalizedEmail.split('@')[0],
            existing.id
          );
      const [updated] = await db
        .update(users)
        .set({
          username: ensuredUsername,
          emailVerified: true,
          photoUrl: existing.photoUrl || input.photoUrl,
          displayName: existing.displayName || input.displayName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return { user: updated, isNewUser: false };
    }

    const cleanDisplayName = input.displayName.trim().slice(0, 80) || 'blozee Writer';
    const generatedUsername = await generateUniqueUsername(
      cleanDisplayName || normalizedEmail.split('@')[0]
    );

    const [created] = await db
      .insert(users)
      .values({
        username: generatedUsername,
        email: normalizedEmail,
        displayName: cleanDisplayName,
        photoUrl: input.photoUrl.slice(0, 500000),
        authProvider: 'google',
        emailVerified: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          emailVerified: true,
          updatedAt: new Date(),
        },
      })
      .returning();
    return { user: created, isNewUser: true };
  } catch (error) {
    console.error('Database query failed (upsertGoogleUserWithStatus):', error);
    throw new Error('Unable to synchronize Google account.', { cause: error });
  }
}

export async function upsertGoogleUser(input: {
  email: string;
  displayName: string;
  photoUrl: string;
}) {
  const { user } = await upsertGoogleUserWithStatus(input);
  return user;
}

export async function createAuthVerificationToken(
  userId: number,
  type: 'email_verify' | 'password_reset',
  ttlMinutes = 60
): Promise<string> {
  try {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHashValue = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await db.insert(authTokens).values({
      userId,
      tokenHash: tokenHashValue,
      type,
      expiresAt,
    });
    return rawToken;
  } catch (error) {
    console.error('Database query failed (createAuthVerificationToken):', error);
    throw new Error('Unable to generate verification token.', { cause: error });
  }
}

export async function consumeAuthVerificationToken(
  rawToken: string,
  type: 'email_verify' | 'password_reset'
): Promise<number | null> {
  try {
    const tokenHashValue = hashToken(rawToken.trim());
    const [record] = await db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHashValue),
          eq(authTokens.type, type),
          isNull(authTokens.usedAt),
          gte(authTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!record) return null;

    await db
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(eq(authTokens.id, record.id));

    return record.userId;
  } catch (error) {
    console.error('Database query failed (consumeAuthVerificationToken):', error);
    throw new Error('Unable to verify token.', { cause: error });
  }
}

export async function markUserEmailVerified(userId: number) {
  try {
    const [updated] = await db
      .update(users)
      .set({ emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database query failed (markUserEmailVerified):', error);
    throw new Error('Unable to verify email address.', { cause: error });
  }
}

export async function updateUserPassword(userId: number, newPasswordHash: string) {
  try {
    await db
      .update(users)
      .set({ passwordHash: newPasswordHash, updatedAt: new Date() })
      .where(eq(users.id, userId));
  } catch (error) {
    console.error('Database query failed (updateUserPassword):', error);
    throw new Error('Unable to update password.', { cause: error });
  }
}

export async function updateUserProfileRecord(
  userId: number,
  updates: {
    username?: string;
    displayName?: string;
    bio?: string;
    skills?: string[];
    photoUrl?: string;
    bannerUrl?: string;
    websiteUrl?: string;
    twitterUrl?: string;
    githubUrl?: string;
    linkedinUrl?: string;
    pushNotificationsEnabled?: boolean;
    mfaEnabled?: boolean;
    totpSecret?: string;
  }
) {
  try {
    await ensureUserExtendedColumns();

    let nextUsername: string | undefined;
    if (updates.username !== undefined) {
      const normalized = normalizeUsername(updates.username);
      if (!isValidUsername(normalized)) {
        throw new Error('INVALID_USERNAME');
      }
      const available = await isUsernameAvailable(normalized, userId);
      if (!available) {
        throw new Error('USERNAME_TAKEN');
      }
      nextUsername = normalized;
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(nextUsername !== undefined ? { username: nextUsername } : {}),
        ...(updates.displayName !== undefined
          ? { displayName: updates.displayName.trim().slice(0, 80) }
          : {}),
        ...(updates.bio !== undefined ? { bio: updates.bio.trim().slice(0, 300) } : {}),
        ...(updates.skills !== undefined
          ? { skills: normalizeSkills(updates.skills) }
          : {}),
        ...(updates.photoUrl !== undefined
          ? { photoUrl: updates.photoUrl.slice(0, 4096) }
          : {}),
        ...(updates.bannerUrl !== undefined
          ? { bannerUrl: updates.bannerUrl.slice(0, 4096) }
          : {}),
        ...(updates.websiteUrl !== undefined
          ? { websiteUrl: updates.websiteUrl.trim().slice(0, 240) }
          : {}),
        ...(updates.twitterUrl !== undefined
          ? { twitterUrl: updates.twitterUrl.trim().slice(0, 240) }
          : {}),
        ...(updates.githubUrl !== undefined
          ? { githubUrl: updates.githubUrl.trim().slice(0, 240) }
          : {}),
        ...(updates.linkedinUrl !== undefined
          ? { linkedinUrl: updates.linkedinUrl.trim().slice(0, 240) }
          : {}),
        ...(updates.pushNotificationsEnabled !== undefined
          ? { pushNotificationsEnabled: updates.pushNotificationsEnabled }
          : {}),
        ...(updates.mfaEnabled !== undefined ? { mfaEnabled: updates.mfaEnabled } : {}),
        ...(updates.totpSecret !== undefined ? { totpSecret: updates.totpSecret } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    if (updated) {
      if (updates.skills !== undefined) {
        const normalizedSkills = normalizeSkills(updates.skills);
        await db.delete(userSkills).where(eq(userSkills.userId, userId));
        if (normalizedSkills.length > 0) {
          await db
            .insert(userSkills)
            .values(normalizedSkills.map((skill) => ({ userId, skill })))
            .onConflictDoNothing();
        }
      }

      const metaEntries: Array<[string, string]> = [];
      if (updates.websiteUrl !== undefined) {
        metaEntries.push(['website_url', updates.websiteUrl.trim().slice(0, 240)]);
      }
      if (updates.twitterUrl !== undefined) {
        metaEntries.push(['twitter_url', updates.twitterUrl.trim().slice(0, 240)]);
      }
      if (updates.githubUrl !== undefined) {
        metaEntries.push(['github_url', updates.githubUrl.trim().slice(0, 240)]);
      }
      if (updates.linkedinUrl !== undefined) {
        metaEntries.push(['linkedin_url', updates.linkedinUrl.trim().slice(0, 240)]);
      }
      if (updates.pushNotificationsEnabled !== undefined) {
        metaEntries.push([
          'push_notifications_enabled',
          updates.pushNotificationsEnabled ? 'true' : 'false',
        ]);
      }
      for (const [metaKey, metaValue] of metaEntries) {
        await db
          .insert(userMetas)
          .values({ userId, metaKey, metaValue })
          .onConflictDoUpdate({
            target: [userMetas.userId, userMetas.metaKey],
            set: { metaValue, updatedAt: new Date() },
          });
      }
    }

    invalidatePublicPostCaches();
    return updated ?? null;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'USERNAME_TAKEN' || error.message === 'INVALID_USERNAME')
    ) {
      throw error;
    }
    console.error('Database query failed (updateUserProfileRecord):', error);
    throw new Error('Unable to update profile.', { cause: error });
  }
}

const authorPublicSelection = {
  username: users.username,
  displayName: users.displayName,
  photoUrl: users.photoUrl,
  bio: users.bio,
};

const postCardSelection = {
  id: posts.id,
  authorId: posts.authorId,
  slug: posts.slug,
  title: posts.title,
  subtitle: posts.subtitle,
  contentType: posts.contentType,
  content: sql<string>`CASE WHEN ${posts.type} = 'feed' OR ${posts.templateType} IN ('post', 'text') THEN ${posts.content} ELSE '' END`,
  excerpt: posts.excerpt,
  coverImage: posts.coverImage,
  category: posts.category,
  status: posts.status,
  visibility: posts.visibility,
  allowedUserIds: posts.allowedUserIds,
  scheduledAt: posts.scheduledAt,
  type: posts.type,
  templateType: posts.templateType,
  repostOfId: posts.repostOfId,
  readingTimeMinutes: posts.readingTimeMinutes,
  viewsCount: posts.viewsCount,
  likesCount: posts.likesCount,
  commentsCount: posts.commentsCount,
  repostsCount: posts.repostsCount,
  publishedAt: posts.publishedAt,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
};

const sidebarPostSelection = {
  id: posts.id,
  authorId: posts.authorId,
  slug: posts.slug,
  title: posts.title,
  subtitle: sql<string>`''`,
  contentType: posts.contentType,
  content: sql<string>`''`,
  excerpt: sql<string>`''`,
  coverImage: sql<string>`''`,
  category: posts.category,
  tags: sql<string[]>`'[]'::jsonb`,
  status: posts.status,
  visibility: posts.visibility,
  allowedUserIds: sql<number[]>`'[]'::jsonb`,
  scheduledAt: posts.scheduledAt,
  type: posts.type,
  templateType: sql<PostTemplateType>`'text'`,
  repostOfId: sql<number | null>`NULL`,
  readingTimeMinutes: posts.readingTimeMinutes,
  viewsCount: posts.viewsCount,
  likesCount: posts.likesCount,
  commentsCount: posts.commentsCount,
  repostsCount: posts.repostsCount,
  publishedAt: posts.publishedAt,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
};

const sidebarAuthorSelection = {
  username: users.username,
  displayName: users.displayName,
  photoUrl: users.photoUrl,
  bio: sql<string>`''`,
};

function canViewerAccessPost(
  post: {
    status: string;
    authorId: number;
    visibility?: string | null;
    allowedUserIds?: number[] | null;
    scheduledAt?: Date | null;
  },
  viewerId?: number | null,
  isAdmin = false
): boolean {
  if (isAdmin || (viewerId && post.authorId === viewerId)) return true;
  if (post.status !== 'published') return false;
  if (post.scheduledAt && post.scheduledAt.getTime() > Date.now()) return false;
  const vis = normalizeVisibility(post.visibility);
  if (vis === 'only_me') return false;
  if (vis === 'specific') {
    if (!viewerId) return false;
    const allowed = Array.isArray(post.allowedUserIds) ? post.allowedUserIds : [];
    return allowed.includes(viewerId);
  }
  return true;
}

function mapPostRow(
  row: {
    post: typeof posts.$inferSelect;
    author: {
      username?: string;
      displayName: string;
      photoUrl: string;
      bio: string;
    };
  },
  likedSet?: Set<number>,
  savedSet?: Set<number>,
  followersMap?: Map<number, number>,
  followedAuthorSet?: Set<number>,
  repostedSet?: Set<number>,
  repostedAt?: string
): BlogPost {
  const templateType = normalizeTemplateType(row.post.templateType);
  const postType = normalizePostType(row.post.type, templateType);
  return {
    id: row.post.id,
    slug: row.post.slug || String(row.post.id),
    authorId: row.post.authorId,
    authorUsername: row.author.username || '',
    authorName: row.author.displayName,
    authorPhoto: row.author.photoUrl,
    authorBio: row.author.bio,
    authorFollowersCount: followersMap ? (followersMap.get(row.post.authorId) ?? 0) : 0,
    authorFollowedByMe: followedAuthorSet ? followedAuthorSet.has(row.post.authorId) : false,
    title: row.post.title,
    subtitle: row.post.subtitle,
    contentType: row.post.contentType === 'markdown' ? 'markdown' : 'text',
    content: row.post.content || '',
    contentHtml:
      row.post.contentType === 'markdown' && row.post.content
        ? markdownToHtml(row.post.content)
        : row.post.content || '',
    excerpt: row.post.excerpt,
    coverImage: row.post.coverImage,
    category: normalizeCategory(row.post.category),
    tags: [],
    status: row.post.status === 'draft' ? 'draft' : 'published',
    visibility: normalizeVisibility(row.post.visibility),
    allowedUserIds: Array.isArray(row.post.allowedUserIds) ? row.post.allowedUserIds : [],
    scheduledAt: row.post.scheduledAt ? row.post.scheduledAt.toISOString() : null,
    mentions: [],
    type: postType,
    templateType,
    templateData: {},
    pollResults: null,
    repostOfId: row.post.repostOfId ?? null,
    repostedPost: null,
    readingTimeMinutes: row.post.readingTimeMinutes,
    viewsCount: row.post.viewsCount,
    likesCount: row.post.likesCount,
    commentsCount: row.post.commentsCount,
    repostsCount: row.post.repostsCount ?? 0,
    likedByMe: likedSet ? likedSet.has(row.post.id) : false,
    savedByMe: savedSet ? savedSet.has(row.post.id) : false,
    repostedByMe: repostedSet ? repostedSet.has(row.post.id) : false,
    repostedAt,
    publishedAt: row.post.publishedAt.toISOString(),
    createdAt: row.post.createdAt.toISOString(),
    updatedAt: row.post.updatedAt.toISOString(),
  };
}

async function attachPollResults(
  mappedPosts: BlogPost[],
  viewerId?: number | null
): Promise<BlogPost[]> {
  if (mappedPosts.length === 0) return mappedPosts;

  const pollMeta = new Map<number, number>();
  for (const post of mappedPosts) {
    if (
      Array.isArray(post.templateData?.pollOptions) &&
      post.templateData.pollOptions.length >= 2
    ) {
      pollMeta.set(post.id, post.templateData.pollOptions.length);
    }
    if (
      post.repostedPost &&
      Array.isArray(post.repostedPost.templateData?.pollOptions) &&
      post.repostedPost.templateData.pollOptions.length >= 2
    ) {
      pollMeta.set(
        post.repostedPost.id,
        post.repostedPost.templateData.pollOptions.length
      );
    }
  }

  if (pollMeta.size === 0) return mappedPosts;

  const pollPostIds = Array.from(pollMeta.keys());
  const [voteCountsRows, myVoteRows] = await Promise.all([
    db
      .select({
        postId: postPollVotes.postId,
        optionIndex: postPollVotes.optionIndex,
        count: sql<number>`count(*)`,
      })
      .from(postPollVotes)
      .where(inArray(postPollVotes.postId, pollPostIds))
      .groupBy(postPollVotes.postId, postPollVotes.optionIndex),
    viewerId
      ? db
          .select({
            postId: postPollVotes.postId,
            optionIndex: postPollVotes.optionIndex,
          })
          .from(postPollVotes)
          .where(
            and(
              eq(postPollVotes.userId, viewerId),
              inArray(postPollVotes.postId, pollPostIds)
            )
          )
      : Promise.resolve([]),
  ]);

  const myVoteMap = new Map(myVoteRows.map((r) => [r.postId, r.optionIndex]));
  const summaryMap = new Map<number, PollVoteSummary>();

  for (const [pollId, len] of pollMeta.entries()) {
    const counts = new Array<number>(len).fill(0);
    let totalVotes = 0;
    for (const row of voteCountsRows) {
      if (row.postId === pollId && row.optionIndex >= 0 && row.optionIndex < len) {
        const c = Number(row.count ?? 0);
        counts[row.optionIndex] = c;
        totalVotes += c;
      }
    }
    summaryMap.set(pollId, {
      counts,
      totalVotes,
      myVoteIndex: myVoteMap.has(pollId) ? (myVoteMap.get(pollId) ?? null) : null,
    });
  }

  return mappedPosts.map((post) => {
    const ownPoll = summaryMap.get(post.id) ?? post.pollResults ?? null;
    const embeddedPoll =
      post.repostedPost && summaryMap.has(post.repostedPost.id)
        ? summaryMap.get(post.repostedPost.id) ?? null
        : post.repostedPost?.pollResults ?? null;

    if (ownPoll || (post.repostedPost && embeddedPoll)) {
      return {
        ...post,
        pollResults: ownPoll,
        ...(post.repostedPost
          ? {
              repostedPost: {
                ...post.repostedPost,
                pollResults: embeddedPoll,
              },
            }
          : {}),
      };
    }
    return post;
  });
}

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function syncNormalizedPostData(
  tx: DbOrTx,
  postId: number,
  tags: string[],
  td: PostTemplateData,
  mentions: string[] = []
) {
  await Promise.all([
    tx.delete(postTags).where(eq(postTags.postId, postId)),
    tx.delete(postMentions).where(eq(postMentions.postId, postId)),
    tx.delete(postMedias).where(eq(postMedias.postId, postId)),
    tx.delete(postPolls).where(eq(postPolls.postId, postId)),
    tx.delete(postCharts).where(eq(postCharts.postId, postId)),
    tx.delete(postQuizes).where(eq(postQuizes.postId, postId)),
    tx.delete(postQas).where(eq(postQas.postId, postId)),
    tx.delete(postCompares).where(eq(postCompares.postId, postId)),
    tx.delete(postMetas).where(eq(postMetas.postId, postId)),
  ]);

  const normalizedTags = Array.from(
    new Set(tags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))
  );
  if (normalizedTags.length > 0) {
    await tx
      .insert(postTags)
      .values(normalizedTags.map((tag) => ({ postId, tag })))
      .onConflictDoNothing();
  }

  const normalizedMentions = Array.from(
    new Set(mentions.map((m) => String(m || '').trim().replace(/^@+/, '').toLowerCase()).filter(Boolean))
  ).slice(0, 20);
  if (normalizedMentions.length > 0) {
    await tx
      .insert(postMentions)
      .values(normalizedMentions.map((username) => ({ postId, username })))
      .onConflictDoNothing();
  }

  const mediaRows: Array<{
    postId: number;
    mediaType: string;
    url: string;
    name: string;
    caption: string;
    layout: string;
    mimeType: string;
    sizeBytes: number | null;
    position: number;
  }> = [];
  let pos = 0;
  const layout = td.mediaLayout || 'grid';
  for (const m of td.media || []) {
    if (!m?.url) continue;
    mediaRows.push({
      postId,
      mediaType: m.kind === 'video' ? 'video' : 'photo',
      url: m.url,
      name: m.name || '',
      caption: m.caption || '',
      layout,
      mimeType: '',
      sizeBytes: null,
      position: pos++,
    });
  }
  for (const a of td.audios || []) {
    if (!a?.url) continue;
    mediaRows.push({
      postId,
      mediaType: 'audio',
      url: a.url,
      name: a.name || '',
      caption: '',
      layout: 'grid',
      mimeType: '',
      sizeBytes: null,
      position: pos++,
    });
  }
  for (const d of td.documents || []) {
    if (!d?.url) continue;
    mediaRows.push({
      postId,
      mediaType: 'document',
      url: d.url,
      name: d.name || '',
      caption: '',
      layout: 'grid',
      mimeType: d.mimeType || '',
      sizeBytes: d.sizeBytes ?? null,
      position: pos++,
    });
  }
  if (mediaRows.length > 0) {
    await tx.insert(postMedias).values(mediaRows);
  }

  if (Array.isArray(td.pollOptions) && td.pollOptions.length > 0) {
    await tx.insert(postPolls).values({
      postId,
      question: '',
      options: td.pollOptions,
    });
  }

  if (td.chart && Array.isArray(td.chart.labels) && td.chart.labels.length > 0) {
    await tx.insert(postCharts).values({
      postId,
      chartType: td.chart.chartType || 'bar',
      title: td.chart.title || '',
      labels: td.chart.labels,
      values: td.chart.values || [],
    });
  }

  if (td.quiz && Array.isArray(td.quiz.questions) && td.quiz.questions.length > 0) {
    await tx.insert(postQuizes).values({
      postId,
      title: td.quiz.title || '',
      mode: td.quiz.mode || 'single',
      questions: td.quiz.questions,
    });
  }

  if (Array.isArray(td.qaItems) && td.qaItems.length > 0) {
    await tx.insert(postQas).values(
      td.qaItems.map((q, idx) => ({
        postId,
        question: q.question,
        answer: q.answer || '',
        position: idx,
      }))
    );
  }

  if (Array.isArray(td.comparison) && td.comparison.length > 0) {
    await tx.insert(postCompares).values(
      td.comparison.map((c, idx) => ({
        postId,
        label: c.label || '',
        imageUrl: c.imageUrl,
        position: idx,
      }))
    );
  }

  const metaRows: Array<{ postId: number; metaKey: string; metaValue: string }> = [];
  if (td.mediaLayout) {
    metaRows.push({ postId, metaKey: 'media_layout', metaValue: td.mediaLayout });
  }
  if (Array.isArray(td.products) && td.products.length > 0) {
    metaRows.push({ postId, metaKey: 'products_json', metaValue: JSON.stringify(td.products) });
  }
  if (td.job && typeof td.job === 'object') {
    metaRows.push({ postId, metaKey: 'job_json', metaValue: JSON.stringify(td.job) });
  }
  if (metaRows.length > 0) {
    await tx.insert(postMetas).values(metaRows);
  }
}

async function attachNormalizedPostData(mappedPosts: BlogPost[]): Promise<BlogPost[]> {
  if (mappedPosts.length === 0) return mappedPosts;
  const postIds = Array.from(new Set(mappedPosts.map((p) => p.id)));

  const res = await db.execute(sql`
    SELECT
      p_id AS post_id,
      COALESCE((SELECT json_agg(t.tag) FROM post_tags t WHERE t.post_id = p_id), '[]'::json) AS tags,
      COALESCE((SELECT json_agg(m.username) FROM post_mentions m WHERE m.post_id = p_id), '[]'::json) AS mentions,
      COALESCE((SELECT json_agg(row_to_json(pm) ORDER BY pm.position ASC) FROM (
        SELECT media_type, url, name, caption, layout, mime_type, size_bytes, position
        FROM post_medias WHERE post_id = p_id
      ) pm), '[]'::json) AS medias,
      (SELECT row_to_json(pp) FROM (
        SELECT question, options, allow_multiple FROM post_polls WHERE post_id = p_id LIMIT 1
      ) pp) AS poll,
      (SELECT row_to_json(pc) FROM (
        SELECT chart_type, title, labels, values FROM post_charts WHERE post_id = p_id LIMIT 1
      ) pc) AS chart,
      (SELECT row_to_json(pq) FROM (
        SELECT title, mode, questions FROM post_quizes WHERE post_id = p_id LIMIT 1
      ) pq) AS quiz,
      COALESCE((SELECT json_agg(row_to_json(qa) ORDER BY qa.position ASC) FROM (
        SELECT question, answer, position FROM post_qas WHERE post_id = p_id
      ) qa), '[]'::json) AS qas,
      COALESCE((SELECT json_agg(row_to_json(cmp) ORDER BY cmp.position ASC) FROM (
        SELECT label, image_url, position FROM post_compares WHERE post_id = p_id
      ) cmp), '[]'::json) AS compares,
      COALESCE((SELECT json_agg(row_to_json(mt)) FROM (
        SELECT meta_key, meta_value FROM post_metas WHERE post_id = p_id
      ) mt), '[]'::json) AS metas
    FROM unnest(ARRAY[${sql.join(postIds.map((id) => sql`${id}`), sql`, `)}]::int[]) AS p_id
  `);

  type AggRow = {
    post_id: number;
    tags: string[] | null;
    mentions: string[] | null;
    medias: Array<{
      media_type: string;
      url: string;
      name: string;
      caption: string;
      layout: string;
      mime_type: string;
      size_bytes: number | null;
      position: number;
    }> | null;
    poll: { question: string; options: string[]; allow_multiple: boolean } | null;
    chart: { chart_type: string; title: string; labels: string[]; values: number[] } | null;
    quiz: {
      title: string;
      mode: string;
      questions: Array<{ question: string; options: string[]; correctIndices: number[] }>;
    } | null;
    qas: Array<{ question: string; answer: string }> | null;
    compares: Array<{ label: string; image_url: string }> | null;
    metas: Array<{ meta_key: string; meta_value: string }> | null;
  };

  const byPostId = new Map<number, AggRow>();
  for (const row of res.rows as unknown as AggRow[]) {
    byPostId.set(Number(row.post_id), row);
  }

  return mappedPosts.map((p) => {
    const agg = byPostId.get(p.id);
    if (!agg) return p;

    const td: PostTemplateData = { ...(p.templateData || {}) };
    const mediaList: NonNullable<PostTemplateData['media']> = [];
    const audioList: NonNullable<PostTemplateData['audios']> = [];
    const docList: NonNullable<PostTemplateData['documents']> = [];

    for (const m of agg.medias || []) {
      if (m.media_type === 'photo' || m.media_type === 'video') {
        mediaList.push({
          url: m.url,
          kind: m.media_type === 'video' ? 'video' : 'image',
          ...(m.name ? { name: m.name } : {}),
          ...(m.caption ? { caption: m.caption } : {}),
        });
      } else if (m.media_type === 'audio') {
        audioList.push({ url: m.url, name: m.name || 'Audio' });
      } else if (m.media_type === 'document') {
        docList.push({
          url: m.url,
          name: m.name || 'Document',
          ...(m.mime_type ? { mimeType: m.mime_type } : {}),
          ...(typeof m.size_bytes === 'number' ? { sizeBytes: m.size_bytes } : {}),
        });
      }
    }

    if (mediaList.length > 0) td.media = mediaList;
    if (audioList.length > 0) td.audios = audioList;
    if (docList.length > 0) td.documents = docList;

    const metaMap = new Map<string, string>();
    for (const mt of agg.metas || []) {
      metaMap.set(mt.meta_key, mt.meta_value);
    }

    const layoutMeta = metaMap.get('media_layout');
    if (layoutMeta) td.mediaLayout = layoutMeta as PostTemplateData['mediaLayout'];

    if (agg.poll && Array.isArray(agg.poll.options) && agg.poll.options.length > 0) {
      td.pollOptions = agg.poll.options;
    }

    if (agg.chart) {
      td.chart = {
        chartType: (agg.chart.chart_type as 'bar' | 'pie' | 'line') || 'bar',
        title: agg.chart.title,
        labels: agg.chart.labels,
        values: agg.chart.values,
      };
    }

    if (agg.quiz) {
      td.quiz = {
        title: agg.quiz.title,
        mode: (agg.quiz.mode as 'single' | 'multiple') || 'single',
        questions: agg.quiz.questions,
      };
    }

    if (agg.qas && agg.qas.length > 0) {
      td.qaItems = agg.qas.map((q) => ({ question: q.question, answer: q.answer }));
    }

    if (agg.compares && agg.compares.length > 0) {
      td.comparison = agg.compares.map((c) => ({ label: c.label, imageUrl: c.image_url }));
    }

    const productsRaw = metaMap.get('products_json');
    if (productsRaw) {
      try {
        td.products = JSON.parse(productsRaw);
      } catch {
        // ignore malformed json
      }
    }

    const jobRaw = metaMap.get('job_json');
    if (jobRaw) {
      try {
        td.job = JSON.parse(jobRaw);
      } catch {
        // ignore malformed json
      }
    }

    return {
      ...p,
      tags: agg.tags ?? [],
      mentions: agg.mentions ?? [],
      templateData: td,
    };
  });
}

async function attachRepostedAndPollData(
  mappedPosts: BlogPost[],
  viewerId?: number | null
): Promise<BlogPost[]> {
  if (mappedPosts.length === 0) return mappedPosts;

  const repostIds = Array.from(
    new Set(
      mappedPosts
        .map((p) => p.repostOfId)
        .filter((id): id is number => typeof id === 'number' && id > 0)
    )
  );

  const [withNormalized, origRows] = await Promise.all([
    attachNormalizedPostData(mappedPosts),
    repostIds.length > 0
      ? db
          .select({
            post: postCardSelection,
            author: authorPublicSelection,
          })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(and(inArray(posts.id, repostIds), eq(posts.status, 'published')))
      : Promise.resolve([]),
  ]);

  let nextPosts = withNormalized;
  if (origRows.length > 0) {

    const origMap = new Map<number, EmbeddedOriginalPost>();
    for (const row of origRows) {
      const tType = normalizeTemplateType(row.post.templateType);
      origMap.set(row.post.id, {
        id: row.post.id,
        slug: row.post.slug || String(row.post.id),
        authorId: row.post.authorId,
        authorUsername: row.author.username || '',
        authorName: row.author.displayName,
        authorPhoto: row.author.photoUrl,
        title: row.post.title,
        subtitle: row.post.subtitle,
        excerpt: row.post.excerpt,
        coverImage: row.post.coverImage,
        category: normalizeCategory(row.post.category),
        tags: [],
        readingTimeMinutes: row.post.readingTimeMinutes,
        type: normalizePostType(row.post.type, tType),
        templateType: tType,
        templateData: {},
        publishedAt: row.post.publishedAt.toISOString(),
      });
    }

    nextPosts = withNormalized.map((p) =>
      p.repostOfId ? { ...p, repostedPost: origMap.get(p.repostOfId) ?? null } : p
    );
  } else {
    nextPosts = withNormalized;
  }

  return attachPollResults(nextPosts, viewerId);
}

async function hydrateRowsForViewer(
  rows: Array<{
    post: typeof posts.$inferSelect;
    author: { username?: string; displayName: string; photoUrl: string; bio: string };
  }>,
  viewerId?: number | null
): Promise<BlogPost[]> {
  if (rows.length === 0) return [];
  await ensureUserExtendedColumns();

  const postIds = rows.map((r) => r.post.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.post.authorId)));

  let likedSet = new Set<number>();
  let savedSet = new Set<number>();
  let repostedSet = new Set<number>();
  let followedAuthorSet = new Set<number>();
  const followersMap = new Map<number, number>();

  const followerCountsPromise = db
    .select({
      followingId: userFollows.followingId,
      count: sql<number>`count(*)`,
    })
    .from(userFollows)
    .where(inArray(userFollows.followingId, authorIds))
    .groupBy(userFollows.followingId);

  if (viewerId) {
    const [followerCounts, likes, saves, reposts, follows] = await Promise.all([
      followerCountsPromise,
      db
        .select({ postId: postLikes.postId })
        .from(postLikes)
        .where(and(eq(postLikes.userId, viewerId), inArray(postLikes.postId, postIds))),
      db
        .select({ postId: savedPosts.postId })
        .from(savedPosts)
        .where(and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds))),
      db
        .select({ postId: postReposts.postId })
        .from(postReposts)
        .where(and(eq(postReposts.userId, viewerId), inArray(postReposts.postId, postIds))),
      db
        .select({ followingId: userFollows.followingId })
        .from(userFollows)
        .where(
          and(
            eq(userFollows.followerId, viewerId),
            inArray(userFollows.followingId, authorIds)
          )
        ),
    ]);
    for (const row of followerCounts) {
      followersMap.set(row.followingId, Number(row.count));
    }
    likedSet = new Set(likes.map((l) => l.postId));
    savedSet = new Set(saves.map((s) => s.postId));
    repostedSet = new Set(reposts.map((r) => r.postId));
    followedAuthorSet = new Set(follows.map((f) => f.followingId));
  } else {
    const followerCounts = await followerCountsPromise;
    for (const row of followerCounts) {
      followersMap.set(row.followingId, Number(row.count));
    }
  }

  const mapped = rows.map((row) =>
    mapPostRow(row, likedSet, savedSet, followersMap, followedAuthorSet, repostedSet)
  );
  return attachRepostedAndPollData(mapped, viewerId);
}

export async function listPublishedPosts(options: {
  category?: string;
  tag?: string;
  search?: string;
  sort?: 'hot' | 'latest' | 'trending' | 'following';
  viewerId?: number | null;
  limit?: number;
  offset?: number;
}): Promise<BlogPost[]> {
  const result = await listPublishedPostsFeed(options);
  return result.posts;
}

async function getCategoryCountsCached(): Promise<Record<string, number>> {
  const now = Date.now();
  if (global._categoryCountsCache && global._categoryCountsCache.expiresAt > now) {
    return global._categoryCountsCache.data;
  }

  const catRows = await db
    .select({
      category: posts.category,
      count: sql<number>`count(*)`,
    })
    .from(posts)
    .where(eq(posts.status, 'published'))
    .groupBy(posts.category);

  const categoryCounts: Record<string, number> = { All: 0 };
  for (const c of BLOG_CATEGORIES) categoryCounts[c] = 0;
  for (const r of catRows) {
    const n = Number(r.count);
    categoryCounts.All += n;
    if (!r.category) continue;
    categoryCounts[r.category] = n;
  }

  global._categoryCountsCache = {
    expiresAt: now + PUBLIC_CACHE_TTL_MS,
    data: categoryCounts,
  };
  return categoryCounts;
}

async function applyViewerFlagsToPosts(
  basePosts: BlogPost[],
  viewerId?: number | null
): Promise<BlogPost[]> {
  if (basePosts.length === 0) {
    return basePosts;
  }

  if (!viewerId) {
    return attachPollResults(basePosts, null);
  }

  const postIds = basePosts.map((p) => p.id);
  const authorIds = Array.from(new Set(basePosts.map((p) => p.authorId)));

  const [likes, saves, reposts, follows, appliedJobs] = await Promise.all([
    db
      .select({ postId: postLikes.postId })
      .from(postLikes)
      .where(and(eq(postLikes.userId, viewerId), inArray(postLikes.postId, postIds))),
    db
      .select({ postId: savedPosts.postId })
      .from(savedPosts)
      .where(and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds))),
    db
      .select({ postId: postReposts.postId })
      .from(postReposts)
      .where(and(eq(postReposts.userId, viewerId), inArray(postReposts.postId, postIds))),
    db
      .select({ followingId: userFollows.followingId })
      .from(userFollows)
      .where(
        and(eq(userFollows.followerId, viewerId), inArray(userFollows.followingId, authorIds))
      ),
    db
      .select({ postId: jobApplications.postId })
      .from(jobApplications)
      .where(
        and(
          eq(jobApplications.applicantId, viewerId),
          inArray(jobApplications.postId, postIds)
        )
      ),
  ]);

  const likedSet = new Set(likes.map((l) => l.postId));
  const savedSet = new Set(saves.map((s) => s.postId));
  const repostedSet = new Set(reposts.map((r) => r.postId));
  const followedSet = new Set(follows.map((f) => f.followingId));
  const appliedSet = new Set(appliedJobs.map((a) => a.postId));

  const flagged = basePosts.map((post) => ({
    ...post,
    likedByMe: likedSet.has(post.id),
    savedByMe: savedSet.has(post.id),
    repostedByMe: repostedSet.has(post.id),
    jobAppliedByMe: appliedSet.has(post.id),
    authorFollowedByMe: followedSet.has(post.authorId),
  }));

  return attachPollResults(flagged, viewerId);
}

export async function listPublishedPostsFeed(options: {
  category?: string;
  tag?: string;
  search?: string;
  sort?: 'hot' | 'latest' | 'trending' | 'following';
  viewerId?: number | null;
  limit?: number;
  offset?: number;
}): Promise<{
  posts: BlogPost[];
  total: number;
  hasMore: boolean;
  categoryCounts: Record<string, number>;
}> {
  try {
    await ensureUserExtendedColumns();
    const offset = Math.max(0, options.offset ?? 0);
    const limit =
      options.limit && options.limit > 0 ? Math.min(options.limit, 100) : 50;
    const effectiveSort = options.sort ?? 'hot';

    if (effectiveSort === 'following' && !options.viewerId) {
      const categoryCounts = await getCategoryCountsCached();
      return { posts: [], total: 0, hasMore: false, categoryCounts };
    }

    const isDefaultHomeQuery =
      !options.viewerId &&
      (!options.category || options.category === 'All') &&
      !options.tag?.trim() &&
      !options.search?.trim() &&
      effectiveSort === 'hot' &&
      offset === 0 &&
      limit === 12;

    const now = Date.now();
    if (
      isDefaultHomeQuery &&
      global._defaultFeedCache &&
      global._defaultFeedCache.expiresAt > now
    ) {
      const cached = global._defaultFeedCache;
      const withPolls = await attachPollResults(cached.posts, null);
      return {
        posts: withPolls,
        total: cached.total,
        hasMore: cached.hasMore,
        categoryCounts: cached.categoryCounts,
      };
    }

    const conditions = [
      eq(posts.status, 'published'),
      or(isNull(posts.scheduledAt), sql`${posts.scheduledAt} <= NOW()`)!,
    ];

    if (options.viewerId) {
      conditions.push(
        or(
          eq(posts.visibility, 'public'),
          eq(posts.authorId, options.viewerId),
          and(
            eq(posts.visibility, 'specific'),
            sql`${posts.allowedUserIds} @> ${JSON.stringify([options.viewerId])}::jsonb`
          )
        )!
      );
    } else {
      conditions.push(eq(posts.visibility, 'public'));
    }

    if (effectiveSort === 'following' && options.viewerId) {
      conditions.push(
        sql`${posts.authorId} IN (SELECT following_id FROM user_follows WHERE follower_id = ${options.viewerId})`
      );
    }

    if (options.category && options.category !== 'All') {
      conditions.push(eq(posts.category, options.category));
    }

    if (options.tag?.trim()) {
      const normalizedTag = options.tag.trim().toLowerCase();
      conditions.push(
        sql`EXISTS (SELECT 1 FROM post_tags pt WHERE pt.post_id = ${posts.id} AND pt.tag = ${normalizedTag})`
      );
    }

    const hasSearch = Boolean(options.search?.trim());
    if (hasSearch) {
      const q = `%${options.search!.trim()}%`;
      conditions.push(
        or(
          ilike(posts.title, q),
          ilike(posts.subtitle, q),
          ilike(posts.excerpt, q),
          ilike(posts.category, q),
          ilike(users.displayName, q)
        )!
      );
    }

    const hotScoreExpr = sql`(${posts.likesCount} * 4 + ${posts.commentsCount} * 6 + ${posts.repostsCount} * 5 + ${posts.viewsCount})`;
    const trendingScoreExpr = sql`(${posts.likesCount} * 5 + ${posts.commentsCount} * 8 + ${posts.repostsCount} * 10 + ${posts.viewsCount})`;
    const orderClauses =
      effectiveSort === 'latest' || effectiveSort === 'following'
        ? [desc(posts.publishedAt)]
        : effectiveSort === 'trending'
          ? [desc(trendingScoreExpr), desc(posts.publishedAt)]
          : options.viewerId
            ? [
                desc(
                  sql`EXISTS (SELECT 1 FROM user_follows uf WHERE uf.follower_id = ${options.viewerId} AND uf.following_id = ${posts.authorId})`
                ),
                desc(hotScoreExpr),
                desc(posts.publishedAt),
              ]
            : [desc(hotScoreExpr), desc(posts.publishedAt)];

    const whereExpr = and(...conditions);

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(whereExpr)
      : db
          .select({ count: sql<number>`count(*)` })
          .from(posts)
          .where(whereExpr);

    const [categoryCounts, countRows, rows] = await Promise.all([
      getCategoryCountsCached(),
      countQuery,
      db
        .select({
          post: postCardSelection,
          author: authorPublicSelection,
          authorFollowersCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${posts.authorId})`,
        })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(whereExpr)
        .orderBy(...orderClauses)
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    const baseMapped = rows.map((row) => ({
      ...mapPostRow(row),
      authorFollowersCount: Number(row.authorFollowersCount ?? 0),
    }));

    const withRepostsAndPolls = await attachRepostedAndPollData(
      baseMapped,
      options.viewerId
    );
    const [withCourseLessons, viewerPosts] = await Promise.all([
      attachCourseLessonsToPosts(withRepostsAndPolls),
      applyViewerFlagsToPosts(withRepostsAndPolls, options.viewerId),
    ]);
    const mergedPosts = viewerPosts.map((vp, idx) => ({
      ...vp,
      ...(withCourseLessons[idx]?.courseLessons
        ? { courseLessons: withCourseLessons[idx].courseLessons }
        : {}),
    }));

    if (isDefaultHomeQuery) {
      const hasMore = offset + rows.length < total;
      global._defaultFeedCache = {
        expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
        posts: withCourseLessons,
        total,
        hasMore,
        categoryCounts,
      };
      return {
        posts: mergedPosts,
        total,
        hasMore,
        categoryCounts,
      };
    }

    return {
      posts: mergedPosts,
      total,
      hasMore: offset + rows.length < total,
      categoryCounts,
    };
  } catch (error) {
    console.error('Database query failed (listPublishedPostsFeed):', error);
    throw new Error('Unable to load published essays.', { cause: error });
  }
}

export async function listAuthorPosts(authorId: number): Promise<BlogPost[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({ post: postCardSelection, author: authorPublicSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.authorId, authorId))
      .orderBy(desc(posts.updatedAt));

    return await hydrateRowsForViewer(rows, authorId);
  } catch (error) {
    console.error('Database query failed (listAuthorPosts):', error);
    throw new Error('Unable to load author posts.', { cause: error });
  }
}

export async function listAuthorPublishedPosts(
  authorId: number,
  excludePostId?: number,
  limitCount = 6
): Promise<BlogPost[]> {
  try {
    const conditions = [eq(posts.authorId, authorId), eq(posts.status, 'published')];
    if (excludePostId) {
      conditions.push(ne(posts.id, excludePostId));
    }
    const rows = await db
      .select({ post: sidebarPostSelection, author: sidebarAuthorSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(and(...conditions))
      .orderBy(desc(posts.publishedAt))
      .limit(limitCount);

    return rows.map((row) => mapPostRow(row));
  } catch (error) {
    console.error('Database query failed (listAuthorPublishedPosts):', error);
    throw new Error('Unable to load author archive.', { cause: error });
  }
}

export async function listRelatedPosts(
  postId: number,
  category: string,
  limitCount = 6
): Promise<BlogPost[]> {
  try {
    const sameCat = await db
      .select({ post: sidebarPostSelection, author: sidebarAuthorSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(
        and(
          eq(posts.status, 'published'),
          ne(posts.id, postId),
          eq(posts.category, category)
        )
      )
      .orderBy(desc(sql`(${posts.likesCount} * 4 + ${posts.viewsCount})`))
      .limit(limitCount);

    if (sameCat.length >= limitCount) {
      return sameCat.map((r) => mapPostRow(r));
    }

    const existingIds = [postId, ...sameCat.map((r) => r.post.id)];
    const fallback = await db
      .select({ post: sidebarPostSelection, author: sidebarAuthorSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(
        and(
          eq(posts.status, 'published'),
          sql`${posts.id} NOT IN (${sql.join(
            existingIds.map((id) => sql`${id}`),
            sql`, `
          )})`
        )
      )
      .orderBy(desc(posts.publishedAt))
      .limit(limitCount - sameCat.length);

    return [...sameCat, ...fallback].map((r) => mapPostRow(r));
  } catch (error) {
    console.error('Database query failed (listRelatedPosts):', error);
    return [];
  }
}

export async function listSavedPosts(userId: number): Promise<BlogPost[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({ post: postCardSelection, author: authorPublicSelection })
      .from(savedPosts)
      .innerJoin(posts, eq(savedPosts.postId, posts.id))
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(and(eq(savedPosts.userId, userId), eq(posts.status, 'published')))
      .orderBy(desc(savedPosts.createdAt));

    return await hydrateRowsForViewer(rows, userId);
  } catch (error) {
    console.error('Database query failed (listSavedPosts):', error);
    throw new Error('Unable to load saved posts.', { cause: error });
  }
}

export async function listLikedPosts(userId: number): Promise<BlogPost[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({ post: postCardSelection, author: authorPublicSelection })
      .from(postLikes)
      .innerJoin(posts, eq(postLikes.postId, posts.id))
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(and(eq(postLikes.userId, userId), eq(posts.status, 'published')))
      .orderBy(desc(postLikes.createdAt));

    return await hydrateRowsForViewer(rows, userId);
  } catch (error) {
    console.error('Database query failed (listLikedPosts):', error);
    throw new Error('Unable to load liked posts.', { cause: error });
  }
}

export async function listRepostedPosts(
  targetUserId: number,
  viewerId?: number | null
): Promise<BlogPost[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({
        post: postCardSelection,
        author: authorPublicSelection,
        repostedAt: postReposts.createdAt,
      })
      .from(postReposts)
      .innerJoin(posts, eq(postReposts.postId, posts.id))
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(
        and(
          eq(postReposts.userId, targetUserId),
          eq(posts.status, 'published'),
          ne(posts.authorId, targetUserId)
        )
      )
      .orderBy(desc(postReposts.createdAt));

    const hydrated = await hydrateRowsForViewer(rows, viewerId);
    return hydrated.map((item, idx) => ({
      ...item,
      repostedAt: rows[idx]?.repostedAt?.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listRepostedPosts):', error);
    throw new Error('Unable to load reposted posts.', { cause: error });
  }
}

export async function getPostByIdForViewer(
  postId: number,
  viewerId?: number | null
): Promise<BlogPost | null> {
  try {
    await ensureUserExtendedColumns();
    const [row] = await db
      .select({ post: posts, author: authorPublicSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.id, postId))
      .limit(1);

    if (!row) return null;
    if (!canViewerAccessPost(row.post, viewerId)) {
      return null;
    }

    const hydrated = await hydrateRowsForViewer([row], viewerId);
    const withLessons = await attachCourseLessonsToPosts(hydrated);
    return withLessons[0] ?? null;
  } catch (error) {
    console.error('Database query failed (getPostByIdForViewer):', error);
    throw new Error('Unable to load essay.', { cause: error });
  }
}

export async function getPostBySlugOrIdForViewer(
  slugOrId: string,
  viewerId?: number | null
): Promise<BlogPost | null> {
  try {
    await ensureUserExtendedColumns();
    const cleaned = slugOrId.trim();
    if (!cleaned) return null;

    let [row] = await db
      .select({ post: posts, author: authorPublicSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.slug, cleaned))
      .limit(1);

    if (!row && /^\d+$/.test(cleaned)) {
      const numericId = Number(cleaned);
      if (Number.isInteger(numericId) && numericId > 0) {
        [row] = await db
          .select({ post: posts, author: authorPublicSelection })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(eq(posts.id, numericId))
          .limit(1);
      }
    }

    if (!row) return null;
    if (!canViewerAccessPost(row.post, viewerId)) {
      return null;
    }

    const hydrated = await hydrateRowsForViewer([row], viewerId);
    const withLessons = await attachCourseLessonsToPosts(hydrated);
    return withLessons[0] ?? null;
  } catch (error) {
    console.error('Database query failed (getPostBySlugOrIdForViewer):', error);
    throw new Error('Unable to load essay.', { cause: error });
  }
}

export async function getPostPageBundle(
  slugOrId: string,
  viewerId?: number | null,
  isAdmin = false
): Promise<PostPageBundle | null> {
  try {
    const cleaned = slugOrId.trim();
    if (!cleaned) return null;

    const cacheMap = getPostBundleCacheMap();
    const now = Date.now();
    const cached = cacheMap.get(cleaned);
    if (cached && cached.expiresAt > now) {
      const [viewerPost, ...viewerRelatedPosts] = await applyViewerFlagsToPosts(
        [cached.post, ...cached.relatedPosts],
        viewerId
      );
      let followedByMe = false;
      if (viewerId && cached.authorBase) {
        const [followRow] = await db
          .select({ id: userFollows.id })
          .from(userFollows)
          .where(
            and(
              eq(userFollows.followerId, viewerId),
              eq(userFollows.followingId, cached.authorBase.id)
            )
          )
          .limit(1);
        followedByMe = Boolean(followRow);
      }

      return {
        post: {
          ...viewerPost,
          authorFollowedByMe: followedByMe,
        },
        highlightedContentHtml: cached.highlightedContentHtml,
        authorProfile: cached.authorBase
          ? { ...cached.authorBase, followedByMe }
          : null,
        authorPosts: cached.authorPosts,
        relatedPosts: viewerRelatedPosts,
        comments: cached.comments,
      };
    }

    const authorFullSelection = {
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      photoUrl: users.photoUrl,
      bannerUrl: users.bannerUrl,
      bio: users.bio,
      skills: users.skills,
      websiteUrl: users.websiteUrl,
      twitterUrl: users.twitterUrl,
      githubUrl: users.githubUrl,
      linkedinUrl: users.linkedinUrl,
      emailVerified: users.emailVerified,
    };

    const bundleMainSelect = {
      post: posts,
      author: authorFullSelection,
      followersCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${posts.authorId})`,
      followingCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.follower_id = ${posts.authorId})`,
      postsCount: sql<number>`(SELECT count(*) FROM posts p2 WHERE p2.author_id = ${posts.authorId} AND p2.status = 'published')`,
    };

    let [row] = await db
      .select(bundleMainSelect)
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.slug, cleaned))
      .limit(1);

    if (!row && /^\d+$/.test(cleaned)) {
      const numericId = Number(cleaned);
      if (Number.isInteger(numericId) && numericId > 0) {
        [row] = await db
          .select(bundleMainSelect)
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(eq(posts.id, numericId))
          .limit(1);
      }
    }

    if (!row) return null;
    if (!canViewerAccessPost(row.post, viewerId, isAdmin)) {
      return null;
    }

    const [authorPosts, relatedPosts, comments] = await Promise.all([
      listAuthorPublishedPosts(row.post.authorId, row.post.id, 6),
      listRelatedPosts(row.post.id, row.post.category, 6),
      listPostComments(row.post.id),
    ]);

    const followersCount = Number(row.followersCount ?? 0);
    const followingCount = Number(row.followingCount ?? 0);
    const postsCount = Number(row.postsCount ?? 0);

    const followersMap = new Map<number, number>([[row.post.authorId, followersCount]]);
    const mappedBase = mapPostRow(
      { post: row.post, author: row.author },
      undefined,
      undefined,
      followersMap,
      undefined
    );
    const [baseWithPoll] = await attachRepostedAndPollData([mappedBase], viewerId);
    const [basePost] = await attachCourseLessonsToPosts([baseWithPoll]);

    const highlightedContentHtml = basePost.contentHtml
      ? highlightHtmlCodeBlocks(basePost.contentHtml)
      : '';

    const authorBase: Omit<AuthorPublicProfile, 'followedByMe'> = {
      id: row.author.id,
      username: row.author.username || '',
      displayName: row.author.displayName,
      photoUrl: row.author.photoUrl,
      bannerUrl: row.author.bannerUrl,
      bio: row.author.bio,
      skills: normalizeSkills(row.author.skills),
      websiteUrl: row.author.websiteUrl,
      twitterUrl: row.author.twitterUrl,
      githubUrl: row.author.githubUrl,
      linkedinUrl: row.author.linkedinUrl,
      emailVerified: row.author.emailVerified,
      followersCount,
      followingCount,
      postsCount,
    };

    const isPubliclyCacheable =
      row.post.status === 'published' &&
      normalizeVisibility(row.post.visibility) === 'public' &&
      (!row.post.scheduledAt || row.post.scheduledAt.getTime() <= Date.now());

    if (isPubliclyCacheable) {
      if (cacheMap.size > 120) {
        cacheMap.clear();
      }
      const cacheEntry: CachedPostBundleBase = {
        expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
        post: basePost,
        highlightedContentHtml,
        authorBase,
        authorPosts,
        relatedPosts,
        comments,
      };
      cacheMap.set(basePost.slug, cacheEntry);
      if (cleaned !== basePost.slug) {
        cacheMap.set(cleaned, cacheEntry);
      }
    }

    const [viewerPost, ...viewerRelatedPosts] = await applyViewerFlagsToPosts(
      [basePost, ...relatedPosts],
      viewerId
    );

    return {
      post: viewerPost,
      highlightedContentHtml,
      authorProfile: {
        ...authorBase,
        followedByMe: viewerPost.authorFollowedByMe ?? false,
      },
      authorPosts,
      relatedPosts: viewerRelatedPosts,
      comments,
    };
  } catch (error) {
    console.error('Database query failed (getPostPageBundle):', error);
    throw new Error('Unable to load essay.', { cause: error });
  }
}

export async function getAuthorPublicProfile(
  authorId: number,
  viewerId?: number | null
): Promise<AuthorPublicProfile | null> {
  try {
    await ensureUserExtendedColumns();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, authorId))
      .limit(1);

    if (!user) return null;
    if (user.isSuspended && viewerId !== user.id) return null;

    const [followersRes, followingRes, postsRes, followedByMeRes, followsBackRes] =
      await Promise.all([
        db
          .select({ count: sql<number>`count(*)` })
          .from(userFollows)
          .where(eq(userFollows.followingId, authorId)),
        db
          .select({ count: sql<number>`count(*)` })
          .from(userFollows)
          .where(eq(userFollows.followerId, authorId)),
        db
          .select({ count: sql<number>`count(*)` })
          .from(posts)
          .where(and(eq(posts.authorId, authorId), eq(posts.status, 'published'))),
        viewerId
          ? db
              .select({ id: userFollows.id })
              .from(userFollows)
              .where(
                and(
                  eq(userFollows.followerId, viewerId),
                  eq(userFollows.followingId, authorId)
                )
              )
              .limit(1)
          : Promise.resolve([]),
        viewerId
          ? db
              .select({ id: userFollows.id })
              .from(userFollows)
              .where(
                and(
                  eq(userFollows.followerId, authorId),
                  eq(userFollows.followingId, viewerId)
                )
              )
              .limit(1)
          : Promise.resolve([]),
      ]);

    return {
      id: user.id,
      username: user.username || '',
      displayName: user.displayName,
      photoUrl: user.photoUrl,
      bannerUrl: user.bannerUrl,
      bio: user.bio,
      skills: normalizeSkills(user.skills),
      websiteUrl: user.websiteUrl,
      twitterUrl: user.twitterUrl,
      githubUrl: user.githubUrl,
      linkedinUrl: user.linkedinUrl,
      emailVerified: user.emailVerified,
      followersCount: Number(followersRes[0]?.count ?? 0),
      followingCount: Number(followingRes[0]?.count ?? 0),
      postsCount: Number(postsRes[0]?.count ?? 0),
      followedByMe: followedByMeRes.length > 0,
      followsViewerBack: followsBackRes.length > 0,
      createdAt: user.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (getAuthorPublicProfile):', error);
    return null;
  }
}

export async function findUsernameByUserId(userId: number): Promise<string | null> {
  try {
    await ensureUserExtendedColumns();
    const [row] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row?.username || null;
  } catch {
    return null;
  }
}

export async function getAuthorPublicProfileByUsername(
  rawUsername: string,
  viewerId?: number | null
): Promise<AuthorPublicProfile | null> {
  try {
    await ensureUserExtendedColumns();
    const normalized = normalizeUsername(rawUsername);
    if (!normalized) return null;
    const [found] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`LOWER(${users.username}) = ${normalized}`)
      .limit(1);
    if (!found) return null;
    return getAuthorPublicProfile(found.id, viewerId);
  } catch (error) {
    console.error('Database query failed (getAuthorPublicProfileByUsername):', error);
    return null;
  }
}

export async function getUserFollowConnections(
  targetUserId: number,
  viewerId?: number | null
): Promise<{
  profile: AuthorPublicProfile;
  followers: FollowConnectionUser[];
  following: FollowConnectionUser[];
} | null> {
  try {
    await ensureUserExtendedColumns();
    const profile = await getAuthorPublicProfile(targetUserId, viewerId);
    if (!profile) return null;

    const [followerRows, followingRows] = await Promise.all([
      db
        .select({
          followedAt: userFollows.createdAt,
          user: {
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            photoUrl: users.photoUrl,
            bio: users.bio,
            emailVerified: users.emailVerified,
          },
        })
        .from(userFollows)
        .innerJoin(users, eq(userFollows.followerId, users.id))
        .where(
          and(
            eq(userFollows.followingId, targetUserId),
            eq(users.isSuspended, false)
          )
        )
        .orderBy(desc(userFollows.createdAt)),
      db
        .select({
          followedAt: userFollows.createdAt,
          user: {
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            photoUrl: users.photoUrl,
            bio: users.bio,
            emailVerified: users.emailVerified,
          },
        })
        .from(userFollows)
        .innerJoin(users, eq(userFollows.followingId, users.id))
        .where(
          and(
            eq(userFollows.followerId, targetUserId),
            eq(users.isSuspended, false)
          )
        )
        .orderBy(desc(userFollows.createdAt)),
    ]);

    const allIds = Array.from(
      new Set([
        ...followerRows.map((r) => r.user.id),
        ...followingRows.map((r) => r.user.id),
      ])
    );

    if (allIds.length === 0) {
      return { profile, followers: [], following: [] };
    }

    const [
      followerCounts,
      followingCounts,
      publishedCounts,
      latestPostsRows,
      viewerFollowingRows,
      viewerFollowerRows,
    ] = await Promise.all([
      db
        .select({
          userId: userFollows.followingId,
          count: sql<number>`count(*)`,
        })
        .from(userFollows)
        .where(inArray(userFollows.followingId, allIds))
        .groupBy(userFollows.followingId),
      db
        .select({
          userId: userFollows.followerId,
          count: sql<number>`count(*)`,
        })
        .from(userFollows)
        .where(inArray(userFollows.followerId, allIds))
        .groupBy(userFollows.followerId),
      db
        .select({
          authorId: posts.authorId,
          count: sql<number>`count(*)`,
        })
        .from(posts)
        .where(and(inArray(posts.authorId, allIds), eq(posts.status, 'published')))
        .groupBy(posts.authorId),
      db
        .select({
          authorId: posts.authorId,
          id: posts.id,
          slug: posts.slug,
          title: posts.title,
          publishedAt: posts.publishedAt,
        })
        .from(posts)
        .where(and(inArray(posts.authorId, allIds), eq(posts.status, 'published')))
        .orderBy(desc(posts.publishedAt)),
      viewerId
        ? db
            .select({ followingId: userFollows.followingId })
            .from(userFollows)
            .where(
              and(
                eq(userFollows.followerId, viewerId),
                inArray(userFollows.followingId, allIds)
              )
            )
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ followerId: userFollows.followerId })
            .from(userFollows)
            .where(
              and(
                eq(userFollows.followingId, viewerId),
                inArray(userFollows.followerId, allIds)
              )
            )
        : Promise.resolve([]),
    ]);

    const followersCountMap = new Map(
      followerCounts.map((r) => [r.userId, Number(r.count)])
    );
    const followingCountMap = new Map(
      followingCounts.map((r) => [r.userId, Number(r.count)])
    );
    const postsCountMap = new Map(
      publishedCounts.map((r) => [r.authorId, Number(r.count)])
    );
    const latestPostMap = new Map<number, { slug: string; title: string }>();
    for (const p of latestPostsRows) {
      if (!latestPostMap.has(p.authorId)) {
        latestPostMap.set(p.authorId, {
          slug: p.slug || String(p.id),
          title: p.title,
        });
      }
    }
    const viewerFollowingSet = new Set(viewerFollowingRows.map((r) => r.followingId));
    const viewerFollowerSet = new Set(viewerFollowerRows.map((r) => r.followerId));

    const mapConnectionRow = (row: {
      followedAt: Date;
      user: {
        id: number;
        username: string;
        displayName: string;
        photoUrl: string;
        bio: string;
        emailVerified: boolean;
      };
    }): FollowConnectionUser => {
      const latest = latestPostMap.get(row.user.id);
      return {
        id: row.user.id,
        username: row.user.username || '',
        displayName: row.user.displayName,
        photoUrl: row.user.photoUrl ? resolveAssetToR2Url(row.user.photoUrl) : '',
        bio: row.user.bio,
        emailVerified: row.user.emailVerified,
        followersCount: followersCountMap.get(row.user.id) ?? 0,
        followingCount: followingCountMap.get(row.user.id) ?? 0,
        postsCount: postsCountMap.get(row.user.id) ?? 0,
        followedByMe: viewerFollowingSet.has(row.user.id),
        followsViewerBack: viewerFollowerSet.has(row.user.id),
        followedAt: row.followedAt.toISOString(),
        latestPostSlug: latest?.slug ?? null,
        latestPostTitle: latest?.title ?? null,
      };
    };

    return {
      profile,
      followers: followerRows.map(mapConnectionRow),
      following: followingRows.map(mapConnectionRow),
    };
  } catch (error) {
    console.error('Database query failed (getUserFollowConnections):', error);
    return null;
  }
}

export async function getUserPublicProfileBundle(
  targetUserId: number,
  viewerId?: number | null
): Promise<{
  profile: AuthorPublicProfile;
  posts: BlogPost[];
  reposts: BlogPost[];
  followers: FollowConnectionUser[];
  following: FollowConnectionUser[];
} | null> {
  try {
    await ensureUserExtendedColumns();
    const [connections, reposts] = await Promise.all([
      getUserFollowConnections(targetUserId, viewerId),
      listRepostedPosts(targetUserId, viewerId),
    ]);
    if (!connections) return null;

    const rawPostRows = await db
      .select({
        post: postCardSelection,
        author: authorPublicSelection,
      })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(and(eq(posts.authorId, targetUserId), eq(posts.status, 'published')))
      .orderBy(desc(posts.publishedAt));

    const postIds = rawPostRows.map((r) => r.post.id);
    let likedSet = new Set<number>();
    let savedSet = new Set<number>();
    let repostedSet = new Set<number>();

    if (viewerId && postIds.length > 0) {
      const [likedRows, savedRows, repostRows] = await Promise.all([
        db
          .select({ postId: postLikes.postId })
          .from(postLikes)
          .where(and(eq(postLikes.userId, viewerId), inArray(postLikes.postId, postIds))),
        db
          .select({ postId: savedPosts.postId })
          .from(savedPosts)
          .where(
            and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds))
          ),
        db
          .select({ postId: postReposts.postId })
          .from(postReposts)
          .where(
            and(eq(postReposts.userId, viewerId), inArray(postReposts.postId, postIds))
          ),
      ]);
      likedSet = new Set(likedRows.map((r) => r.postId));
      savedSet = new Set(savedRows.map((r) => r.postId));
      repostedSet = new Set(repostRows.map((r) => r.postId));
    }

    const followersMap = new Map<number, number>([
      [targetUserId, connections.profile.followersCount],
    ]);
    const followedSet = new Set<number>(
      connections.profile.followedByMe ? [targetUserId] : []
    );

    const rawMapped = rawPostRows.map((row) =>
      mapPostRow(row, likedSet, savedSet, followersMap, followedSet, repostedSet)
    );
    const mappedPosts = await attachRepostedAndPollData(rawMapped, viewerId);

    const totalViews = mappedPosts.reduce((sum, item) => sum + item.viewsCount, 0);
    const totalLikes = mappedPosts.reduce((sum, item) => sum + item.likesCount, 0);
    const totalComments = mappedPosts.reduce((sum, item) => sum + item.commentsCount, 0);

    return {
      profile: {
        ...connections.profile,
        totalViews,
        totalLikes,
        totalComments,
      },
      posts: mappedPosts,
      reposts,
      followers: connections.followers,
      following: connections.following,
    };
  } catch (error) {
    console.error('Database query failed (getUserPublicProfileBundle):', error);
    return null;
  }
}

export async function getUserPublicProfileBundleByUsername(
  rawUsername: string,
  viewerId?: number | null
): Promise<{
  profile: AuthorPublicProfile;
  posts: BlogPost[];
  reposts: BlogPost[];
  followers: FollowConnectionUser[];
  following: FollowConnectionUser[];
} | null> {
  try {
    await ensureUserExtendedColumns();
    const normalized = normalizeUsername(rawUsername);
    if (!normalized) return null;
    const [found] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`LOWER(${users.username}) = ${normalized}`)
      .limit(1);
    if (!found) return null;
    return getUserPublicProfileBundle(found.id, viewerId);
  } catch (error) {
    console.error('Database query failed (getUserPublicProfileBundleByUsername):', error);
    return null;
  }
}

export async function togglePostSave(
  postId: number,
  userId: number
): Promise<{ saved: boolean }> {
  try {
    await ensureUserExtendedColumns();
    const [existing] = await db
      .select({ id: savedPosts.id })
      .from(savedPosts)
      .where(and(eq(savedPosts.postId, postId), eq(savedPosts.userId, userId)))
      .limit(1);

    if (existing) {
      await db.delete(savedPosts).where(eq(savedPosts.id, existing.id));
      return { saved: false };
    }

    await db.insert(savedPosts).values({ postId, userId });
    return { saved: true };
  } catch (error) {
    console.error('Database query failed (togglePostSave):', error);
    throw new Error('Unable to update saved state.', { cause: error });
  }
}

function escapeCommentHtml(text: string): string {
  if (!text) return '';
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
    .join('');
}

export async function togglePostRepost(
  postId: number,
  userId: number,
  options?: { comment?: string; remove?: boolean }
): Promise<{ reposted: boolean; repostsCount: number; repostPostId?: number | null }> {
  try {
    await ensureUserExtendedColumns();
    return await db.transaction(async (tx) => {
      const [clickedPost] = await tx
        .select({
          id: posts.id,
          authorId: posts.authorId,
          repostOfId: posts.repostOfId,
          status: posts.status,
        })
        .from(posts)
        .where(and(eq(posts.id, postId), eq(posts.status, 'published')))
        .limit(1);

      if (!clickedPost) {
        throw new Error('POST_NOT_FOUND');
      }

      const rootPostId = clickedPost.repostOfId ?? clickedPost.id;
      const [rootPost] = await tx
        .select({
          id: posts.id,
          authorId: posts.authorId,
          title: posts.title,
          excerpt: posts.excerpt,
          category: posts.category,
          status: posts.status,
        })
        .from(posts)
        .where(and(eq(posts.id, rootPostId), eq(posts.status, 'published')))
        .limit(1);

      if (!rootPost) {
        throw new Error('POST_NOT_FOUND');
      }

      if (rootPost.authorId === userId) {
        throw new Error('SELF_REPOST');
      }

      const [existingRepost] = await tx
        .select({ id: postReposts.id })
        .from(postReposts)
        .where(and(eq(postReposts.postId, rootPostId), eq(postReposts.userId, userId)))
        .limit(1);

      const [existingRepostPost] = await tx
        .select({ id: posts.id })
        .from(posts)
        .where(and(eq(posts.repostOfId, rootPostId), eq(posts.authorId, userId)))
        .limit(1);

      const shouldRemove =
        Boolean(options?.remove) ||
        (options?.comment === undefined && Boolean(existingRepost));

      if (shouldRemove) {
        if (existingRepost) {
          await tx.delete(postReposts).where(eq(postReposts.id, existingRepost.id));
        }
        await tx
          .delete(posts)
          .where(and(eq(posts.repostOfId, rootPostId), eq(posts.authorId, userId)));

        const [updatedPost] = await tx
          .update(posts)
          .set({
            repostsCount: sql`GREATEST(${posts.repostsCount} - 1, 0)`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, rootPostId))
          .returning({ repostsCount: posts.repostsCount });

        invalidatePublicPostCaches();
        return {
          reposted: false,
          repostsCount: updatedPost?.repostsCount ?? 0,
          repostPostId: null,
        };
      }

      const cleanComment = (options?.comment || '')
        .trim()
        .slice(0, VALIDATION_LIMITS.REPOST_COMMENT_MAX);
      const commentHtml = escapeCommentHtml(cleanComment);

      if (existingRepost && existingRepostPost) {
        const [updatedShare] = await tx
          .update(posts)
          .set({
            subtitle: cleanComment,
            content: commentHtml,
            excerpt: cleanComment || rootPost.excerpt,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, existingRepostPost.id))
          .returning({ id: posts.id });

        const [rootRow] = await tx
          .select({ repostsCount: posts.repostsCount })
          .from(posts)
          .where(eq(posts.id, rootPostId))
          .limit(1);

        invalidatePublicPostCaches();
        return {
          reposted: true,
          repostsCount: rootRow?.repostsCount ?? 1,
          repostPostId: updatedShare?.id ?? existingRepostPost.id,
        };
      }

      if (!existingRepost) {
        await tx.insert(postReposts).values({ postId: rootPostId, userId });
      }

      const shareSlug = await generateUniqueSlug(
        `${rootPost.title}-share-${userId}-${Date.now().toString(36)}`
      );
      const [createdShare] = await tx
        .insert(posts)
        .values({
          authorId: userId,
          slug: shareSlug,
          title: rootPost.title,
          subtitle: cleanComment,
          contentType: 'text',
          content: commentHtml,
          excerpt: cleanComment || rootPost.excerpt,
          coverImage: '',
          category: rootPost.category,
          status: 'published',
          type: 'feed',
          templateType: 'text',
          repostOfId: rootPostId,
          readingTimeMinutes: 1,
          publishedAt: new Date(),
        })
        .returning({ id: posts.id });

      let finalCount = 1;
      if (!existingRepost) {
        const [updatedPost] = await tx
          .update(posts)
          .set({
            repostsCount: sql`${posts.repostsCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, rootPostId))
          .returning({ repostsCount: posts.repostsCount });
        finalCount = updatedPost?.repostsCount ?? 1;

        await tx.insert(notifications).values({
          recipientId: rootPost.authorId,
          actorId: userId,
          type: 'repost',
          postId: rootPostId,
          excerpt: (cleanComment || rootPost.title).slice(0, 160),
          read: false,
        });
      } else {
        const [rootRow] = await tx
          .select({ repostsCount: posts.repostsCount })
          .from(posts)
          .where(eq(posts.id, rootPostId))
          .limit(1);
        finalCount = rootRow?.repostsCount ?? 1;
      }

      invalidatePublicPostCaches();
      return {
        reposted: true,
        repostsCount: finalCount,
        repostPostId: createdShare?.id ?? null,
      };
    });
  } catch (error) {
    if (error instanceof Error && (error.message === 'POST_NOT_FOUND' || error.message === 'SELF_REPOST')) {
      throw error;
    }
    console.error('Database query failed (togglePostRepost):', error);
    throw new Error('Unable to update repost state.', { cause: error });
  }
}

export async function voteOnPostPoll(
  postId: number,
  userId: number,
  optionIndex: number
): Promise<PollVoteSummary> {
  await ensureUserExtendedColumns();
  const [post] = await db
    .select({
      id: posts.id,
      status: posts.status,
      templateType: posts.templateType,
    })
    .from(posts)
    .where(and(eq(posts.id, postId), eq(posts.status, 'published')))
    .limit(1);

  const [poll] = post
    ? await db
        .select({ options: postPolls.options })
        .from(postPolls)
        .where(eq(postPolls.postId, post.id))
        .limit(1)
    : [];

  const opts = Array.isArray(poll?.options) ? poll.options : [];
  if (!post || opts.length < 2) {
    throw new Error('POLL_NOT_FOUND');
  }
  if (optionIndex < 0 || optionIndex >= opts.length) {
    throw new Error('INVALID_POLL_OPTION');
  }

  await db
    .insert(postPollVotes)
    .values({
      postId,
      userId,
      optionIndex,
    })
    .onConflictDoUpdate({
      target: [postPollVotes.postId, postPollVotes.userId],
      set: { optionIndex },
    });

  const voteCountsRows = await db
    .select({
      optionIndex: postPollVotes.optionIndex,
      count: sql<number>`count(*)`,
    })
    .from(postPollVotes)
    .where(eq(postPollVotes.postId, postId))
    .groupBy(postPollVotes.optionIndex);

  const counts = new Array<number>(opts.length).fill(0);
  let totalVotes = 0;
  for (const row of voteCountsRows) {
    if (row.optionIndex >= 0 && row.optionIndex < opts.length) {
      const c = Number(row.count ?? 0);
      counts[row.optionIndex] = c;
      totalVotes += c;
    }
  }

  invalidatePublicPostCaches();
  return {
    counts,
    totalVotes,
    myVoteIndex: optionIndex,
  };
}

export async function toggleUserFollow(
  followerId: number,
  followingId: number
): Promise<{ following: boolean; followersCount: number }> {
  if (followerId === followingId) {
    throw new Error('You cannot follow yourself.');
  }
  try {
    await ensureUserExtendedColumns();
    const [existing] = await db
      .select({ id: userFollows.id })
      .from(userFollows)
      .where(
        and(
          eq(userFollows.followerId, followerId),
          eq(userFollows.followingId, followingId)
        )
      )
      .limit(1);

    let following = false;
    if (existing) {
      await db.delete(userFollows).where(eq(userFollows.id, existing.id));
      await db
        .delete(notifications)
        .where(
          and(
            eq(notifications.recipientId, followingId),
            eq(notifications.actorId, followerId),
            eq(notifications.type, 'follow'),
            eq(notifications.read, false)
          )
        );
      following = false;
    } else {
      await db.insert(userFollows).values({ followerId, followingId });
      following = true;

      const [existingFollowNotif] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientId, followingId),
            eq(notifications.actorId, followerId),
            eq(notifications.type, 'follow'),
            eq(notifications.read, false)
          )
        )
        .limit(1);

      if (!existingFollowNotif) {
        await db.insert(notifications).values({
          recipientId: followingId,
          actorId: followerId,
          type: 'follow',
          postId: null,
          excerpt: '',
          read: false,
        });
      }
    }

    const [countRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(userFollows)
      .where(eq(userFollows.followingId, followingId));

    invalidatePublicPostCaches();
    return {
      following,
      followersCount: Number(countRow?.count ?? 0),
    };
  } catch (error) {
    console.error('Database query failed (toggleUserFollow):', error);
    throw new Error('Unable to update follow status.', { cause: error });
  }
}

export async function generateUniqueSlug(
  titleOrSlug: string,
  excludePostId?: number
): Promise<string> {
  const base = slugifyTitle(titleOrSlug);
  let candidate = base;
  let suffix = 2;

  while (suffix < 200) {
    const conditions = [eq(posts.slug, candidate)];
    if (excludePostId) {
      conditions.push(ne(posts.id, excludePostId));
    }
    const [existing] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(and(...conditions))
      .limit(1);
    if (!existing) {
      return candidate;
    }
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  return `${base}-${Date.now()}`;
}

export async function createBlogPost(input: {
  authorId: number;
  title: string;
  subtitle: string;
  contentType?: 'text' | 'markdown';
  content?: string;
  contentHtml: string;
  excerpt: string;
  coverImage: string;
  category: BlogCategory | '';
  tags: string[];
  status: 'draft' | 'published';
  visibility?: PostVisibility;
  allowedUserIds?: number[];
  scheduledAt?: Date | null;
  mentions?: string[];
  type?: PostType;
  templateType?: PostTemplateType;
  templateData?: PostTemplateData;
  courseLessons?: CourseLessonItem[];
  readingTimeMinutes: number;
}) {
  try {
    await ensureUserExtendedColumns();
    const templateType = normalizeTemplateType(input.templateType);
    const postType = normalizePostType(input.type, templateType);
    const isInlinePost =
      !input.title.trim() &&
      (postType === 'feed' ||
        postType === 'product' ||
        templateType === 'post' ||
        templateType === 'text');
    const slug = await generateUniqueSlug(
      isInlinePost
        ? crypto.randomBytes(5).toString('hex')
        : input.title.trim() || input.templateType || 'post'
    );
    const templateData = sanitizeTemplateData(templateType, input.templateData ?? {});
    const visibility = normalizeVisibility(input.visibility);
    const allowedUserIds =
      visibility === 'specific' ? normalizeAllowedUserIds(input.allowedUserIds) : [];
    const scheduledAt =
      input.scheduledAt && !Number.isNaN(input.scheduledAt.getTime())
        ? input.scheduledAt
        : null;
    const mentions = Array.isArray(input.mentions)
      ? Array.from(
          new Set(
            input.mentions
              .map((m) => String(m || '').trim().replace(/^@+/, '').toLowerCase())
              .filter(Boolean)
          )
        ).slice(0, 20)
      : [];

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(posts)
        .values({
          authorId: input.authorId,
          slug,
          title: input.title,
          subtitle: input.subtitle,
          contentType: input.contentType === 'markdown' ? 'markdown' : 'text',
          content: input.content ?? input.contentHtml,
          excerpt: input.excerpt,
          coverImage: input.coverImage,
          category: input.category,
          status: input.status,
          visibility,
          allowedUserIds,
          scheduledAt,
          type: postType,
          templateType,
          readingTimeMinutes: input.readingTimeMinutes,
          publishedAt: scheduledAt ?? new Date(),
        })
        .returning();

      await syncNormalizedPostData(tx, inserted.id, input.tags, templateData, mentions);

      if (
        templateType === 'course' &&
        Array.isArray(input.courseLessons) &&
        input.courseLessons.length > 0
      ) {
        for (let lIdx = 0; lIdx < Math.min(input.courseLessons.length, 30); lIdx++) {
          const lesson = input.courseLessons[lIdx];
          const lessonTitle = String(lesson.title || '').trim().slice(0, 140);
          if (!lessonTitle) continue;
          const [createdLesson] = await tx
            .insert(courseLessons)
            .values({
              postId: inserted.id,
              title: lessonTitle,
              description: String(lesson.description || '').trim().slice(0, 400),
              position: lIdx,
            })
            .returning({ id: courseLessons.id });

          if (Array.isArray(lesson.topics) && lesson.topics.length > 0) {
            for (let tIdx = 0; tIdx < Math.min(lesson.topics.length, 30); tIdx++) {
              const topic = lesson.topics[tIdx];
              const topicTemplateType = normalizeTemplateType(topic.templateType || 'post');
              const topicTemplateData = sanitizeTemplateData(
                topicTemplateType,
                topic.templateData ?? {}
              );
              const topicHtml = sanitizeHtml(String(topic.contentHtml || ''));
              const topicTitle =
                String(topic.title || '').trim().slice(0, 160) || `Topic ${tIdx + 1}`;
              await tx.insert(courseTopics).values({
                lessonId: createdLesson.id,
                title: topicTitle,
                contentHtml: topicHtml,
                templateType: topicTemplateType,
                templateData: topicTemplateData,
                position: tIdx,
              });
            }
          }
        }
      }

      return inserted;
    });

    invalidatePublicPostCaches();
    return created;
  } catch (error) {
    console.error('Database query failed (createBlogPost):', error);
    throw new Error('Unable to publish essay.', { cause: error });
  }
}

export async function updateBlogPost(
  postId: number,
  authorId: number,
  input: {
    title: string;
    subtitle: string;
    contentType?: 'text' | 'markdown';
    content?: string;
    contentHtml: string;
    excerpt: string;
    coverImage: string;
    category: BlogCategory | '';
    tags: string[];
    status: 'draft' | 'published';
    visibility?: PostVisibility;
    allowedUserIds?: number[];
    scheduledAt?: Date | null;
    mentions?: string[];
    type?: PostType;
    templateType?: PostTemplateType;
    templateData?: PostTemplateData;
    courseLessons?: CourseLessonItem[];
    readingTimeMinutes: number;
  },
  isAdmin = false
) {
  try {
    await ensureUserExtendedColumns();
    const whereOwner = isAdmin
      ? eq(posts.id, postId)
      : and(eq(posts.id, postId), eq(posts.authorId, authorId));

    const [existing] = await db
      .select()
      .from(posts)
      .where(whereOwner)
      .limit(1);

    if (!existing) return null;

    const nextSlug =
      existing.slug && existing.slug.trim()
        ? existing.slug
        : await generateUniqueSlug(
            input.title.trim() || crypto.randomBytes(5).toString('hex'),
            postId
          );

    const templateType =
      input.templateType !== undefined
        ? normalizeTemplateType(input.templateType)
        : normalizeTemplateType(existing.templateType);
    const postType =
      input.type !== undefined
        ? normalizePostType(input.type, templateType)
        : input.templateType !== undefined
          ? normalizePostType(undefined, templateType)
          : normalizePostType(existing.type, templateType);
    const templateData =
      input.templateData !== undefined
        ? sanitizeTemplateData(templateType, input.templateData)
        : {};
    const visibility =
      input.visibility !== undefined
        ? normalizeVisibility(input.visibility)
        : normalizeVisibility(existing.visibility);
    const allowedUserIds =
      visibility === 'specific'
        ? input.allowedUserIds !== undefined
          ? normalizeAllowedUserIds(input.allowedUserIds)
          : existing.allowedUserIds
        : [];
    const scheduledAt =
      input.scheduledAt !== undefined ? input.scheduledAt : existing.scheduledAt;
    const mentions =
      input.mentions !== undefined
        ? Array.from(
            new Set(
              input.mentions
                .map((m) => String(m || '').trim().replace(/^@+/, '').toLowerCase())
                .filter(Boolean)
            )
          ).slice(0, 20)
        : undefined;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(posts)
        .set({
          slug: nextSlug,
          title: input.title,
          subtitle: input.subtitle,
          ...(input.contentType !== undefined ? { contentType: input.contentType } : {}),
          ...(input.content !== undefined
            ? { content: input.content }
            : { content: input.contentHtml }),
          excerpt: input.excerpt,
          coverImage: input.coverImage,
          category: input.category,
          status: input.status,
          visibility,
          allowedUserIds,
          scheduledAt,
          type: postType,
          templateType,
          readingTimeMinutes: input.readingTimeMinutes,
          publishedAt:
            existing.status === 'draft' && input.status === 'published'
              ? scheduledAt ?? new Date()
              : existing.publishedAt,
          updatedAt: new Date(),
        })
        .where(whereOwner)
        .returning();

      if (row) {
        const nextMentions =
          mentions !== undefined
            ? mentions
            : (
                await tx
                  .select({ username: postMentions.username })
                  .from(postMentions)
                  .where(eq(postMentions.postId, row.id))
              ).map((m) => m.username);
        await syncNormalizedPostData(tx, row.id, input.tags, templateData, nextMentions);
      }

      if (row && templateType === 'course' && Array.isArray(input.courseLessons)) {
        await tx.delete(courseLessons).where(eq(courseLessons.postId, postId));
        for (let lIdx = 0; lIdx < Math.min(input.courseLessons.length, 30); lIdx++) {
          const lesson = input.courseLessons[lIdx];
          const lessonTitle = String(lesson.title || '').trim().slice(0, 140);
          if (!lessonTitle) continue;
          const [createdLesson] = await tx
            .insert(courseLessons)
            .values({
              postId,
              title: lessonTitle,
              description: String(lesson.description || '').trim().slice(0, 400),
              position: lIdx,
            })
            .returning({ id: courseLessons.id });

          if (Array.isArray(lesson.topics) && lesson.topics.length > 0) {
            for (let tIdx = 0; tIdx < Math.min(lesson.topics.length, 30); tIdx++) {
              const topic = lesson.topics[tIdx];
              const topicTemplateType = normalizeTemplateType(topic.templateType || 'post');
              const topicTemplateData = sanitizeTemplateData(
                topicTemplateType,
                topic.templateData ?? {}
              );
              const topicHtml = sanitizeHtml(String(topic.contentHtml || ''));
              const topicTitle =
                String(topic.title || '').trim().slice(0, 160) || `Topic ${tIdx + 1}`;
              await tx.insert(courseTopics).values({
                lessonId: createdLesson.id,
                title: topicTitle,
                contentHtml: topicHtml,
                templateType: topicTemplateType,
                templateData: topicTemplateData,
                position: tIdx,
              });
            }
          }
        }
      }

      return row ?? null;
    });

    invalidatePublicPostCaches();
    return updated;
  } catch (error) {
    console.error('Database query failed (updateBlogPost):', error);
    throw new Error('Unable to update essay.', { cause: error });
  }
}

export async function deleteBlogPost(
  postId: number,
  authorId: number,
  isAdmin = false
): Promise<boolean> {
  try {
    const whereOwner = isAdmin
      ? eq(posts.id, postId)
      : and(eq(posts.id, postId), eq(posts.authorId, authorId));
    const [existing] = await db
      .select({
        id: posts.id,
        authorId: posts.authorId,
        repostOfId: posts.repostOfId,
      })
      .from(posts)
      .where(whereOwner)
      .limit(1);

    if (!existing) return false;

    const deleted = await db
      .delete(posts)
      .where(whereOwner)
      .returning({ id: posts.id });

    if (deleted.length > 0) {
      if (existing.repostOfId) {
        await db
          .delete(postReposts)
          .where(
            and(
              eq(postReposts.postId, existing.repostOfId),
              eq(postReposts.userId, existing.authorId)
            )
          );
        await db
          .update(posts)
          .set({
            repostsCount: sql`GREATEST(${posts.repostsCount} - 1, 0)`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, existing.repostOfId));
      }
      invalidatePublicPostCaches();
    }
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed (deleteBlogPost):', error);
    throw new Error('Unable to delete essay.', { cause: error });
  }
}

export async function recordPostView(
  postId: number,
  userId?: number | null,
  viewerHash = ''
): Promise<void> {
  try {
    const dateKey = getTodayDateKey();
    await db.transaction(async (tx) => {
      const [post] = await tx
        .select({ id: posts.id, status: posts.status })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);
      if (!post || post.status !== 'published') return;

      await tx.insert(postViews).values({
        postId,
        userId: userId ?? null,
        viewerHash: viewerHash.slice(0, 128),
      });

      await tx
        .update(posts)
        .set({ viewsCount: sql`${posts.viewsCount} + 1` })
        .where(eq(posts.id, postId));

      await tx
        .insert(dailyPostStats)
        .values({ postId, dateKey, views: 1, likes: 0, comments: 0 })
        .onConflictDoUpdate({
          target: [dailyPostStats.postId, dailyPostStats.dateKey],
          set: {
            views: sql`${dailyPostStats.views} + 1`,
            updatedAt: new Date(),
          },
        });
    });
  } catch (error) {
    console.error('Database query failed (recordPostView):', error);
    throw new Error('Unable to record view.', { cause: error });
  }
}

export async function togglePostLike(
  postId: number,
  userId: number
): Promise<{ liked: boolean; likesCount: number }> {
  try {
    const dateKey = getTodayDateKey();
    return await db.transaction(async (tx) => {
      const [post] = await tx
        .select()
        .from(posts)
        .where(and(eq(posts.id, postId), eq(posts.status, 'published')))
        .limit(1);

      if (!post) {
        throw new Error('Essay not found.');
      }

      const [existingLike] = await tx
        .select()
        .from(postLikes)
        .where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId)))
        .limit(1);

      if (existingLike) {
        await tx.delete(postLikes).where(eq(postLikes.id, existingLike.id));
        const [updatedPost] = await tx
          .update(posts)
          .set({
            likesCount: sql`GREATEST(${posts.likesCount} - 1, 0)`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, postId))
          .returning({ likesCount: posts.likesCount });

        invalidatePublicPostCaches();
        return { liked: false, likesCount: updatedPost.likesCount };
      }

      await tx.insert(postLikes).values({ postId, userId });
      const [updatedPost] = await tx
        .update(posts)
        .set({
          likesCount: sql`${posts.likesCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId))
        .returning({ likesCount: posts.likesCount });

      await tx
        .insert(dailyPostStats)
        .values({ postId, dateKey, views: 0, likes: 1, comments: 0 })
        .onConflictDoUpdate({
          target: [dailyPostStats.postId, dailyPostStats.dateKey],
          set: {
            likes: sql`${dailyPostStats.likes} + 1`,
            updatedAt: new Date(),
          },
        });

      if (post.authorId !== userId) {
        await tx.insert(notifications).values({
          recipientId: post.authorId,
          actorId: userId,
          type: 'like',
          postId,
          excerpt: post.title.slice(0, 160),
          read: false,
        });
      }

      invalidatePublicPostCaches();
      return { liked: true, likesCount: updatedPost.likesCount };
    });
  } catch (error) {
    console.error('Database query failed (togglePostLike):', error);
    throw new Error('Unable to update like.', { cause: error });
  }
}

export async function listPostComments(postId: number): Promise<PostComment[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({
        comment: postComments,
        author: {
          username: users.username,
          displayName: users.displayName,
          photoUrl: users.photoUrl,
        },
        authorFollowersCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${postComments.authorId})`,
      })
      .from(postComments)
      .innerJoin(users, eq(postComments.authorId, users.id))
      .where(eq(postComments.postId, postId))
      .orderBy(desc(postComments.createdAt));

    return rows.map((row) => ({
      id: row.comment.id,
      postId: row.comment.postId,
      parentId: row.comment.parentId ?? null,
      authorId: row.comment.authorId,
      authorUsername: row.author.username || '',
      authorName: row.author.displayName,
      authorPhoto: row.author.photoUrl,
      authorFollowersCount: Number(row.authorFollowersCount ?? 0),
      body: row.comment.body,
      createdAt: row.comment.createdAt.toISOString(),
      updatedAt: row.comment.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listPostComments):', error);
    throw new Error('Unable to load comments.', { cause: error });
  }
}

export async function createPostComment(
  postId: number,
  userId: number,
  body: string,
  parentId?: number | null
): Promise<PostComment> {
  try {
    await ensureUserExtendedColumns();
    const dateKey = getTodayDateKey();
    const cleanBody = body.trim().slice(0, 2000);
    return await db.transaction(async (tx) => {
      const [post] = await tx
        .select()
        .from(posts)
        .where(and(eq(posts.id, postId), eq(posts.status, 'published')))
        .limit(1);

      if (!post) {
        throw new Error('Published essay not found.');
      }

      let validParent: { id: number; authorId: number } | null = null;
      if (parentId !== undefined && parentId !== null) {
        const [parentRow] = await tx
          .select({ id: postComments.id, authorId: postComments.authorId })
          .from(postComments)
          .where(and(eq(postComments.id, parentId), eq(postComments.postId, postId)))
          .limit(1);
        if (!parentRow) {
          throw new Error('Parent comment not found.');
        }
        validParent = parentRow;
      }

      const [inserted] = await tx
        .insert(postComments)
        .values({
          postId,
          authorId: userId,
          parentId: validParent ? validParent.id : null,
          body: cleanBody,
        })
        .returning();

      await tx
        .update(posts)
        .set({
          commentsCount: sql`${posts.commentsCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId));

      await tx
        .insert(dailyPostStats)
        .values({ postId, dateKey, views: 0, likes: 0, comments: 1 })
        .onConflictDoUpdate({
          target: [dailyPostStats.postId, dailyPostStats.dateKey],
          set: {
            comments: sql`${dailyPostStats.comments} + 1`,
            updatedAt: new Date(),
          },
        });

      const notifiedRecipientIds = new Set<number>();
      if (validParent && validParent.authorId !== userId) {
        notifiedRecipientIds.add(validParent.authorId);
        await tx.insert(notifications).values({
          recipientId: validParent.authorId,
          actorId: userId,
          type: 'comment',
          postId,
          excerpt: cleanBody.slice(0, 160),
          read: false,
        });
      }

      if (post.authorId !== userId && !notifiedRecipientIds.has(post.authorId)) {
        await tx.insert(notifications).values({
          recipientId: post.authorId,
          actorId: userId,
          type: 'comment',
          postId,
          excerpt: cleanBody.slice(0, 160),
          read: false,
        });
      }

      const [author] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const [followerRow] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(userFollows)
        .where(eq(userFollows.followingId, userId));

      invalidatePublicPostCaches();
      return {
        id: inserted.id,
        postId: inserted.postId,
        parentId: inserted.parentId ?? null,
        authorId: inserted.authorId,
        authorUsername: author?.username || '',
        authorName: author?.displayName || 'Reader',
        authorPhoto: author?.photoUrl || '',
        authorFollowersCount: Number(followerRow?.count ?? 0),
        body: inserted.body,
        createdAt: inserted.createdAt.toISOString(),
        updatedAt: inserted.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database query failed (createPostComment):', error);
    if (error instanceof Error && error.message.includes('not found')) {
      throw error;
    }
    throw new Error('Unable to submit comment.', { cause: error });
  }
}

export async function removePostComment(
  commentId: number,
  postId: number,
  requesterId: number
): Promise<boolean> {
  try {
    await ensureUserExtendedColumns();
    return await db.transaction(async (tx) => {
      const [comment] = await tx
        .select()
        .from(postComments)
        .where(and(eq(postComments.id, commentId), eq(postComments.postId, postId)))
        .limit(1);
      if (!comment) return false;

      const [post] = await tx
        .select({ authorId: posts.authorId })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);

      if (comment.authorId !== requesterId && post?.authorId !== requesterId) {
        return false;
      }

      // Collect target comment and all nested child replies so no orphaned replies remain
      const allPostComments = await tx
        .select({ id: postComments.id, parentId: postComments.parentId })
        .from(postComments)
        .where(eq(postComments.postId, postId));

      const idsToDelete = new Set<number>([commentId]);
      let added = true;
      while (added) {
        added = false;
        for (const c of allPostComments) {
          if (c.parentId !== null && idsToDelete.has(c.parentId) && !idsToDelete.has(c.id)) {
            idsToDelete.add(c.id);
            added = true;
          }
        }
      }

      await tx
        .delete(postComments)
        .where(inArray(postComments.id, Array.from(idsToDelete)));

      const [remaining] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(postComments)
        .where(eq(postComments.postId, postId));
      await tx
        .update(posts)
        .set({
          commentsCount: Number(remaining?.count ?? 0),
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId));
      invalidatePublicPostCaches();
      return true;
    });
  } catch (error) {
    console.error('Database query failed (removePostComment):', error);
    throw new Error('Unable to delete comment.', { cause: error });
  }
}

export async function getAuthorAnalyticsSummary(
  authorId: number,
  days = 14
): Promise<AnalyticsSummary> {
  try {
    const authorPosts = await listAuthorPosts(authorId);
    const totalViews = authorPosts.reduce((sum, p) => sum + p.viewsCount, 0);
    const totalLikes = authorPosts.reduce((sum, p) => sum + p.likesCount, 0);
    const totalComments = authorPosts.reduce((sum, p) => sum + p.commentsCount, 0);
    const publishedCount = authorPosts.filter((p) => p.status === 'published').length;
    const draftCount = authorPosts.length - publishedCount;
    const engagementRate =
      totalViews > 0
        ? Number((((totalLikes + totalComments) / totalViews) * 100).toFixed(1))
        : 0;

    // Build contiguous date range
    const dateKeys: string[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      dateKeys.push(`${y}-${m}-${day}`);
    }

    const dailyMap = new Map<string, DailyStatPoint>();
    for (const key of dateKeys) {
      dailyMap.set(key, { dateKey: key, views: 0, likes: 0, comments: 0 });
    }

    if (authorPosts.length > 0) {
      const postIds = authorPosts.map((p) => p.id);
      const rows = await db
        .select()
        .from(dailyPostStats)
        .where(
          and(
            inArray(dailyPostStats.postId, postIds),
            inArray(dailyPostStats.dateKey, dateKeys)
          )
        );
      for (const row of rows) {
        const entry = dailyMap.get(row.dateKey);
        if (entry) {
          entry.views += row.views;
          entry.likes += row.likes;
          entry.comments += row.comments;
        }
      }
    }

    const catMap = new Map<string, CategoryBreakdown>();
    for (const p of authorPosts) {
      const current = catMap.get(p.category) ?? {
        category: p.category,
        posts: 0,
        views: 0,
        likes: 0,
        comments: 0,
      };
      current.posts += 1;
      current.views += p.viewsCount;
      current.likes += p.likesCount;
      current.comments += p.commentsCount;
      catMap.set(p.category, current);
    }

    return {
      totalViews,
      totalLikes,
      totalComments,
      publishedCount,
      draftCount,
      engagementRate,
      dailySeries: Array.from(dailyMap.values()),
      categoryBreakdown: Array.from(catMap.values()).sort((a, b) => b.views - a.views),
      posts: authorPosts,
    };
  } catch (error) {
    console.error('Database query failed (getAuthorAnalyticsSummary):', error);
    throw new Error('Unable to load analytics dashboard.', { cause: error });
  }
}

export async function listUserNotifications(userId: number): Promise<UserNotification[]> {
  try {
    const rows = await db
      .select({
        notification: notifications,
        actor: {
          displayName: users.displayName,
          photoUrl: users.photoUrl,
        },
        post: {
          title: posts.title,
          slug: posts.slug,
        },
      })
      .from(notifications)
      .innerJoin(users, eq(notifications.actorId, users.id))
      .leftJoin(posts, eq(notifications.postId, posts.id))
      .where(eq(notifications.recipientId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    return rows.map((row) => {
      const rawType = row.notification.type;
      const type: UserNotification['type'] =
        rawType === 'comment'
          ? 'comment'
          : rawType === 'follow'
            ? 'follow'
            : rawType === 'repost'
              ? 'repost'
              : 'like';

      return {
        id: row.notification.id,
        recipientId: row.notification.recipientId,
        actorId: row.notification.actorId,
        actorName: row.actor.displayName,
        actorPhoto: row.actor.photoUrl,
        type,
        postId: row.notification.postId ?? null,
        postSlug:
          row.post?.slug ||
          (row.notification.postId ? String(row.notification.postId) : undefined),
        postTitle: row.post?.title ?? '',
        excerpt: row.notification.excerpt,
        read: row.notification.read,
        createdAt: row.notification.createdAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database query failed (listUserNotifications):', error);
    throw new Error('Unable to load notifications.', { cause: error });
  }
}

export async function markNotificationRead(userId: number, notifId: number) {
  try {
    await db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.recipientId, userId)));
  } catch (error) {
    console.error('Database query failed (markNotificationRead):', error);
    throw new Error('Unable to update notification.', { cause: error });
  }
}

export async function markAllNotificationsRead(userId: number) {
  try {
    await db
      .update(notifications)
      .set({ read: true })
      .where(eq(notifications.recipientId, userId));
  } catch (error) {
    console.error('Database query failed (markAllNotificationsRead):', error);
    throw new Error('Unable to mark notifications as read.', { cause: error });
  }
}

export async function deleteUserNotification(userId: number, notifId: number) {
  try {
    await db
      .delete(notifications)
      .where(and(eq(notifications.id, notifId), eq(notifications.recipientId, userId)));
  } catch (error) {
    console.error('Database query failed (deleteUserNotification):', error);
    throw new Error('Unable to dismiss notification.', { cause: error });
  }
}

export async function clearUserNotifications(userId: number) {
  try {
    await db.delete(notifications).where(eq(notifications.recipientId, userId));
  } catch (error) {
    console.error('Database query failed (clearUserNotifications):', error);
    throw new Error('Unable to clear notifications.', { cause: error });
  }
}

export async function listTrendingPosts(limitCount = 6): Promise<BlogPost[]> {
  try {
    await ensureUserExtendedColumns();
    const now = Date.now();
    if (
      global._trendingPostsCache &&
      global._trendingPostsCache.limit === limitCount &&
      global._trendingPostsCache.expiresAt > now
    ) {
      return global._trendingPostsCache.data;
    }

    const rows = await db
      .select({ post: sidebarPostSelection, author: sidebarAuthorSelection })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.status, 'published'))
      .orderBy(
        desc(
          sql`(${posts.likesCount} * 4 + ${posts.commentsCount} * 6 + ${posts.viewsCount})`
        )
      )
      .limit(limitCount);

    const mapped = rows.map((row) => mapPostRow(row));
    global._trendingPostsCache = {
      expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
      limit: limitCount,
      data: mapped,
    };
    return mapped;
  } catch (error) {
    console.error('Database query failed (listTrendingPosts):', error);
    throw new Error('Unable to load trending essays.', { cause: error });
  }
}

export async function listTrendingWriters(
  viewerId?: number | null,
  limitCount = 6
): Promise<TrendingWriter[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        bio: users.bio,
        skills: users.skills,
        emailVerified: users.emailVerified,
        followersCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${users.id})`,
        postsCount: sql<number>`(SELECT count(*) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published')`,
        totalViews: sql<number>`COALESCE((SELECT SUM(p.views_count) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published'), 0)`,
        totalLikes: sql<number>`COALESCE((SELECT SUM(p.likes_count) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published'), 0)`,
      })
      .from(users)
      .where(
        viewerId
          ? and(eq(users.isSuspended, false), ne(users.id, viewerId))
          : eq(users.isSuspended, false)
      )
      .orderBy(
        desc(
          sql`(
            (SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${users.id}) * 15 +
            COALESCE((SELECT SUM(p.likes_count) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published'), 0) * 3 +
            COALESCE((SELECT SUM(p.views_count) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published'), 0) * 0.2 +
            (SELECT count(*) FROM posts p WHERE p.author_id = ${users.id} AND p.status = 'published') * 8
          )`
        )
      )
      .limit(limitCount);

    const writerIds = rows.map((r) => r.id);
    let followedSet = new Set<number>();
    if (viewerId && writerIds.length > 0) {
      const followRows = await db
        .select({ followingId: userFollows.followingId })
        .from(userFollows)
        .where(
          and(
            eq(userFollows.followerId, viewerId),
            inArray(userFollows.followingId, writerIds)
          )
        );
      followedSet = new Set(followRows.map((f) => f.followingId));
    }

    return rows.map((r) => ({
      id: r.id,
      username: r.username || '',
      displayName: r.displayName,
      photoUrl: r.photoUrl,
      bio: r.bio,
      skills: normalizeSkills(r.skills),
      emailVerified: r.emailVerified,
      followersCount: Number(r.followersCount ?? 0),
      postsCount: Number(r.postsCount ?? 0),
      totalViews: Number(r.totalViews ?? 0),
      followedByMe: followedSet.has(r.id),
    }));
  } catch (error) {
    console.error('Database query failed (listTrendingWriters):', error);
    return [];
  }
}

export async function seedStarterPostsForAuthor(authorId: number): Promise<number> {
  try {
    const existingCount = await db
      .select({ count: sql<number>`count(*)` })
      .from(posts);
    if (Number(existingCount[0]?.count ?? 0) > 0) {
      return 0;
    }

    const starterItems: Array<{
      title: string;
      subtitle: string;
      category: BlogCategory;
      tags: string[];
      coverImage: string;
      readingTimeMinutes: number;
      contentHtml: string;
    }> = [
      {
        title: 'The Quiet Geometry of Sunlit Courtyards',
        subtitle:
          'How travertine thresholds, shadow rhythm, and deliberate negative space shape contemporary civic architecture.',
        category: 'Architecture',
        tags: ['spatial-design', 'minimalism', 'concrete'],
        coverImage: GENERATED_ASSETS.covers[0].url,
        readingTimeMinutes: 5,
        contentHtml:
          '<p>Morning light enters an unhurried courtyard not merely as illumination, but as a structural instrument. Across mid-century civic pavilions, architects learned that proportion and shadow carry as much weight as poured concrete.</p><h2>Thresholds Between Void and Solid</h2><p>When a colonnade interrupts direct sunlight, it establishes a natural cadence for movement. Visitors slow down instinctively where warm stone meets cool shade.</p><blockquote>Architecture begins where material honesty meets the passage of a single afternoon.</blockquote><p>Modern digital publications can learn a quiet lesson from these rooms: generous margins and disciplined hierarchy let ideas breathe without competing for attention.</p>',
      },
      {
        title: 'Grid Discipline and Editorial Typography',
        subtitle:
          'Why classic specimen proportions and measured line lengths still outperform ornamental interface clutter.',
        category: 'Design',
        tags: ['typography', 'editorial', 'systems'],
        coverImage: GENERATED_ASSETS.covers[1].url,
        readingTimeMinutes: 4,
        contentHtml:
          '<p>Every durable reading experience rests on an invisible grid. Long before screens existed, punchcutters calibrated serif contrast and baseline rhythm so readers could sustain focus across hundreds of pages.</p><h2>Measure, Leading, and Optical Balance</h2><p>Setting prose between sixty-five and seventy-five characters per line keeps the eye anchored. Pairing an expressive display serif with crisp sans metadata creates immediate structural clarity.</p><ul><li>Use typographic separators instead of crowded badge enclosures.</li><li>Reserve accent color strictly for primary interactive moments.</li><li>Protect whitespace as an active design element.</li></ul>',
      },
      {
        title: 'Calm Engineering for Long-Lived Software',
        subtitle:
          'Designing resilient relational schemas, predictable latency budgets, and interfaces that age with grace.',
        category: 'Engineering',
        tags: ['postgres', 'architecture', 'craft'],
        coverImage: GENERATED_ASSETS.covers[2].url,
        readingTimeMinutes: 6,
        contentHtml:
          '<p>Software craftsmanship reveals itself years after launch day. When schemas are normalized cleanly and state transitions remain explicit, teams spend less time untangling regressions and more time refining utility.</p><h2>Relational Integrity as a Foundation</h2><p>Parameterized queries, strict ownership checks, and atomic transactions turn fragile workflows into dependable systems. Simplicity at the data layer unlocks confidence across the entire stack.</p><blockquote>Clarity in code and clarity in prose spring from the same habit: removing everything that does not serve the reader.</blockquote>',
      },
      {
        title: 'Notes from the Late-Afternoon Reading Room',
        subtitle:
          'On slow journalism, physical journals, and why thoughtful community dialogue remains irreplaceable online.',
        category: 'Culture',
        tags: ['reading', 'essays', 'community'],
        coverImage: GENERATED_ASSETS.covers[3].url,
        readingTimeMinutes: 4,
        contentHtml:
          '<p>Walk into any sunlit library at four o’clock and you notice an immediate shift in posture. Without algorithmic noise competing for every glance, attention settles onto a single essay or notebook page.</p><h2>Building Spaces Worth Returning To</h2><p>Healthy online publications foster thoughtful replies rather than reflexive outrage. When readers share considered annotations beneath a piece, the essay evolves into a living seminar.</p>',
      },
    ];

    const r2Status = getR2ConfigStatus();
    const r2BaseUrl = r2Status.configured
      ? r2Status.publicBaseUrl || '/api/media'
      : null;

    const today = new Date();
    await db.transaction(async (tx) => {
      for (let i = 0; i < starterItems.length; i++) {
        const item = starterItems[i];
        const pubDate = new Date(today);
        pubDate.setDate(today.getDate() - (3 - i));
        const views = 140 - i * 18;
        const likes = 18 - i * 3;
        const comments = 4 - Math.min(i, 2);

        const slug = await generateUniqueSlug(item.title);
        const [inserted] = await tx
          .insert(posts)
          .values({
            authorId,
            slug,
            title: item.title,
            subtitle: item.subtitle,
            contentType: 'text',
            content: item.contentHtml,
            excerpt: item.subtitle,
            coverImage: resolveAssetToR2Url(item.coverImage, r2BaseUrl),
            category: item.category,
            status: 'published',
            readingTimeMinutes: item.readingTimeMinutes,
            viewsCount: views,
            likesCount: likes,
            commentsCount: comments,
            publishedAt: pubDate,
          })
          .returning();

        if (item.tags.length > 0) {
          await tx
            .insert(postTags)
            .values(
              item.tags.map((tag) => ({
                postId: inserted.id,
                tag: tag.trim().toLowerCase(),
              }))
            )
            .onConflictDoNothing();
        }

        for (let d = 6; d >= 0; d--) {
          const statDate = new Date(today);
          statDate.setDate(today.getDate() - d);
          const dateKey = `${statDate.getFullYear()}-${String(
            statDate.getMonth() + 1
          ).padStart(2, '0')}-${String(statDate.getDate()).padStart(2, '0')}`;
          await tx.insert(dailyPostStats).values({
            postId: inserted.id,
            dateKey,
            views: Math.max(4, Math.round(views / 7) + ((d + i) % 5)),
            likes: Math.max(0, Math.round(likes / 7) + (d % 2)),
            comments: d % 3 === 0 ? 1 : 0,
          });
        }
      }
    });

    invalidatePublicPostCaches();
    return starterItems.length;
  } catch (error) {
    console.error('Database query failed (seedStarterPostsForAuthor):', error);
    throw new Error('Unable to populate starter archive.', { cause: error });
  }
}

export async function getAdminSettings(): Promise<SignupAlertSettings> {
  try {
    await ensureUserExtendedColumns();
    const [existing] = await db
      .select()
      .from(adminSettings)
      .where(eq(adminSettings.id, 1))
      .limit(1);

    if (existing) {
      return {
        signupEmailAlertEnabled: existing.signupEmailAlertEnabled,
        signupAlertRecipient: existing.signupAlertRecipient,
        updatedAt: existing.updatedAt.toISOString(),
      };
    }

    const defaultRecipient = getAdminEmail();
    const [created] = await db
      .insert(adminSettings)
      .values({
        id: 1,
        signupEmailAlertEnabled: true,
        signupAlertRecipient: defaultRecipient,
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      return {
        signupEmailAlertEnabled: created.signupEmailAlertEnabled,
        signupAlertRecipient: created.signupAlertRecipient,
        updatedAt: created.updatedAt.toISOString(),
      };
    }

    const [fallback] = await db
      .select()
      .from(adminSettings)
      .where(eq(adminSettings.id, 1))
      .limit(1);

    return {
      signupEmailAlertEnabled: fallback?.signupEmailAlertEnabled ?? true,
      signupAlertRecipient: fallback?.signupAlertRecipient ?? defaultRecipient,
      updatedAt: (fallback?.updatedAt ?? new Date()).toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (getAdminSettings):', error);
    return {
      signupEmailAlertEnabled: true,
      signupAlertRecipient: getAdminEmail(),
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function updateAdminSettings(input: {
  signupEmailAlertEnabled?: boolean;
  signupAlertRecipient?: string;
}): Promise<SignupAlertSettings> {
  await ensureUserExtendedColumns();
  const current = await getAdminSettings();
  const nextEnabled =
    typeof input.signupEmailAlertEnabled === 'boolean'
      ? input.signupEmailAlertEnabled
      : current.signupEmailAlertEnabled;
  const nextRecipient =
    typeof input.signupAlertRecipient === 'string' && input.signupAlertRecipient.trim()
      ? input.signupAlertRecipient.trim().toLowerCase()
      : current.signupAlertRecipient;

  const [updated] = await db
    .insert(adminSettings)
    .values({
      id: 1,
      signupEmailAlertEnabled: nextEnabled,
      signupAlertRecipient: nextRecipient,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: adminSettings.id,
      set: {
        signupEmailAlertEnabled: nextEnabled,
        signupAlertRecipient: nextRecipient,
        updatedAt: new Date(),
      },
    })
    .returning();

  return {
    signupEmailAlertEnabled: updated.signupEmailAlertEnabled,
    signupAlertRecipient: updated.signupAlertRecipient,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function createSignupAlertLog(input: {
  newUserId: number;
  newUserEmail: string;
  newUserName: string;
  authProvider: string;
  recipientEmail: string;
  deliveryStatus: 'sent' | 'disabled' | 'not_configured' | 'failed';
  deliveryChannel: string;
  errorMessage?: string;
}) {
  try {
    await ensureUserExtendedColumns();
    await db.insert(signupAlertLogs).values({
      newUserId: input.newUserId,
      newUserEmail: input.newUserEmail.slice(0, 160),
      newUserName: input.newUserName.slice(0, 100),
      authProvider: input.authProvider.slice(0, 24),
      recipientEmail: input.recipientEmail.slice(0, 160),
      deliveryStatus: input.deliveryStatus,
      deliveryChannel: input.deliveryChannel.slice(0, 32),
      errorMessage: (input.errorMessage || '').slice(0, 300),
    });
  } catch (error) {
    console.error('Database query failed (createSignupAlertLog):', error);
  }
}

export async function listSignupAlertLogs(limitCount = 25): Promise<SignupAlertLogItem[]> {
  try {
    await ensureUserExtendedColumns();
    const rows = await db
      .select()
      .from(signupAlertLogs)
      .orderBy(desc(signupAlertLogs.createdAt))
      .limit(limitCount);

    return rows.map((row) => ({
      id: row.id,
      newUserId: row.newUserId,
      newUserEmail: row.newUserEmail,
      newUserName: row.newUserName,
      authProvider: row.authProvider,
      recipientEmail: row.recipientEmail,
      deliveryStatus:
        row.deliveryStatus === 'sent' ||
        row.deliveryStatus === 'disabled' ||
        row.deliveryStatus === 'failed'
          ? row.deliveryStatus
          : 'not_configured',
      deliveryChannel: row.deliveryChannel,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listSignupAlertLogs):', error);
    return [];
  }
}

export async function listAdminReports(limitCount = 100): Promise<AdminReportRow[]> {
  try {
    await ensureUserExtendedColumns();
    const rawReports = await db
      .select()
      .from(contentReports)
      .orderBy(desc(contentReports.createdAt))
      .limit(limitCount);

    if (rawReports.length === 0) return [];

    const userIds = new Set<number>();
    const postIds = new Set<number>();
    const commentIds = new Set<number>();

    for (const r of rawReports) {
      userIds.add(r.reporterId);
      if (r.resolvedById) userIds.add(r.resolvedById);
      if (r.postId) postIds.add(r.postId);
      if (r.commentId) commentIds.add(r.commentId);
    }

    const [commentRows, postRowsDirect] = await Promise.all([
      commentIds.size > 0
        ? db
            .select()
            .from(postComments)
            .where(inArray(postComments.id, Array.from(commentIds)))
        : Promise.resolve([]),
      postIds.size > 0
        ? db.select().from(posts).where(inArray(posts.id, Array.from(postIds)))
        : Promise.resolve([]),
    ]);

    const commentMap = new Map(commentRows.map((c) => [c.id, c]));
    for (const c of commentRows) {
      userIds.add(c.authorId);
      postIds.add(c.postId);
    }

    const extraPostIds = Array.from(postIds).filter(
      (id) => !postRowsDirect.some((p) => p.id === id)
    );
    const extraPostRows =
      extraPostIds.length > 0
        ? await db.select().from(posts).where(inArray(posts.id, extraPostIds))
        : [];
    const postMap = new Map([...postRowsDirect, ...extraPostRows].map((p) => [p.id, p]));
    for (const p of postMap.values()) {
      userIds.add(p.authorId);
    }

    const userRows =
      userIds.size > 0
        ? await db
            .select({
              id: users.id,
              displayName: users.displayName,
              email: users.email,
            })
            .from(users)
            .where(inArray(users.id, Array.from(userIds)))
        : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    return rawReports.map((r) => {
      const reporter = userMap.get(r.reporterId);
      const resolver = r.resolvedById ? userMap.get(r.resolvedById) : undefined;
      const comment = r.commentId ? commentMap.get(r.commentId) : undefined;
      const effectivePostId = r.postId ?? comment?.postId ?? null;
      const post = effectivePostId ? postMap.get(effectivePostId) : undefined;
      const targetAuthor =
        r.targetType === 'comment' && comment
          ? userMap.get(comment.authorId)
          : post
            ? userMap.get(post.authorId)
            : undefined;

      const normalizedStatus: AdminReportRow['status'] =
        r.status === 'resolved' || r.status === 'dismissed' ? r.status : 'open';

      return {
        id: r.id,
        reporterId: r.reporterId,
        reporterName: reporter?.displayName ?? 'Member',
        reporterEmail: reporter?.email ?? '',
        targetType: r.targetType === 'comment' ? 'comment' : 'post',
        postId: effectivePostId,
        postSlug: post?.slug || (effectivePostId ? String(effectivePostId) : ''),
        postTitle: post?.title ?? (effectivePostId ? `Post #${effectivePostId}` : 'Removed post'),
        postStatus: post ? (post.status === 'draft' ? 'draft' : 'published') : null,
        commentId: r.commentId ?? null,
        commentBody: comment?.body ?? '',
        targetAuthorName: targetAuthor?.displayName ?? 'Unknown author',
        reason: r.reason,
        details: r.details,
        status: normalizedStatus,
        adminNote: r.adminNote,
        resolvedByName: resolver?.displayName ?? '',
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database query failed (listAdminReports):', error);
    return [];
  }
}

export async function listAdminRecentActivity(
  limitCount = 60
): Promise<AdminActivityItem[]> {
  try {
    await ensureUserExtendedColumns();
    const rawNotifs = await db
      .select()
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(limitCount);

    if (rawNotifs.length === 0) return [];

    const userIds = Array.from(
      new Set(rawNotifs.flatMap((n) => [n.actorId, n.recipientId]))
    );
    const postIds = Array.from(
      new Set(rawNotifs.map((n) => n.postId).filter((id): id is number => Boolean(id)))
    );

    const [userRows, postRows] = await Promise.all([
      userIds.length > 0
        ? db
            .select({
              id: users.id,
              displayName: users.displayName,
              email: users.email,
            })
            .from(users)
            .where(inArray(users.id, userIds))
        : Promise.resolve([]),
      postIds.length > 0
        ? db
            .select({ id: posts.id, slug: posts.slug, title: posts.title })
            .from(posts)
            .where(inArray(posts.id, postIds))
        : Promise.resolve([]),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u]));
    const postMap = new Map(postRows.map((p) => [p.id, p]));

    return rawNotifs.map((n) => {
      const actor = userMap.get(n.actorId);
      const recipient = userMap.get(n.recipientId);
      const post = n.postId ? postMap.get(n.postId) : undefined;
      const type: AdminActivityItem['type'] =
        n.type === 'comment'
          ? 'comment'
          : n.type === 'follow'
            ? 'follow'
            : n.type === 'repost'
              ? 'repost'
              : 'like';
      return {
        id: n.id,
        type,
        actorName: actor?.displayName ?? 'Member',
        actorEmail: actor?.email ?? '',
        recipientName: recipient?.displayName ?? 'Member',
        postId: n.postId ?? null,
        postSlug: post?.slug || (n.postId ? String(n.postId) : ''),
        postTitle: post?.title ?? '',
        excerpt: n.excerpt,
        createdAt: n.createdAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database query failed (listAdminRecentActivity):', error);
    return [];
  }
}

export async function createContentReport(input: {
  reporterId: number;
  targetType: 'post' | 'comment';
  postId?: number | null;
  commentId?: number | null;
  reason: string;
  details?: string;
}): Promise<{ reportId: number; duplicate: boolean }> {
  await ensureUserExtendedColumns();

  let resolvedPostId: number | null = input.postId ?? null;
  let resolvedCommentId: number | null = input.commentId ?? null;

  if (input.targetType === 'comment') {
    if (!resolvedCommentId) {
      throw new Error('Comment ID is required.');
    }
    const [comment] = await db
      .select({ id: postComments.id, postId: postComments.postId })
      .from(postComments)
      .where(eq(postComments.id, resolvedCommentId))
      .limit(1);
    if (!comment) {
      throw new Error('Comment not found.');
    }
    resolvedPostId = comment.postId;

    const [existing] = await db
      .select({ id: contentReports.id })
      .from(contentReports)
      .where(
        and(
          eq(contentReports.reporterId, input.reporterId),
          eq(contentReports.targetType, 'comment'),
          eq(contentReports.commentId, resolvedCommentId),
          eq(contentReports.status, 'open')
        )
      )
      .limit(1);
    if (existing) {
      return { reportId: existing.id, duplicate: true };
    }
  } else {
    if (!resolvedPostId) {
      throw new Error('Post ID is required.');
    }
    const [post] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.id, resolvedPostId))
      .limit(1);
    if (!post) {
      throw new Error('Post not found.');
    }
    resolvedCommentId = null;

    const [existing] = await db
      .select({ id: contentReports.id })
      .from(contentReports)
      .where(
        and(
          eq(contentReports.reporterId, input.reporterId),
          eq(contentReports.targetType, 'post'),
          eq(contentReports.postId, resolvedPostId),
          eq(contentReports.status, 'open')
        )
      )
      .limit(1);
    if (existing) {
      return { reportId: existing.id, duplicate: true };
    }
  }

  const [created] = await db
    .insert(contentReports)
    .values({
      reporterId: input.reporterId,
      targetType: input.targetType,
      postId: resolvedPostId,
      commentId: resolvedCommentId,
      reason: input.reason.trim().slice(0, 120),
      details: (input.details || '').trim().slice(0, 1000),
      status: 'open',
    })
    .returning({ id: contentReports.id });

  return { reportId: created.id, duplicate: false };
}

export async function adminResolveReport(
  reportId: number,
  adminUserId: number,
  input: {
    status: 'open' | 'resolved' | 'dismissed';
    action?: 'none' | 'unpublish_post' | 'delete_post' | 'delete_comment';
    adminNote?: string;
  }
): Promise<boolean> {
  await ensureUserExtendedColumns();
  const [report] = await db
    .select()
    .from(contentReports)
    .where(eq(contentReports.id, reportId))
    .limit(1);
  if (!report) return false;

  if (input.action === 'unpublish_post' && report.postId) {
    await adminUpdatePost(report.postId, { status: 'draft' });
  } else if (input.action === 'delete_post' && report.postId) {
    await adminDeletePost(report.postId);
  } else if (input.action === 'delete_comment' && report.commentId) {
    await adminDeleteComment(report.commentId);
  }

  await db
    .update(contentReports)
    .set({
      status: input.status,
      adminNote:
        input.adminNote !== undefined
          ? input.adminNote.trim().slice(0, 500)
          : report.adminNote,
      resolvedById: input.status === 'open' ? null : adminUserId,
      resolvedAt: input.status === 'open' ? null : new Date(),
    })
    .where(eq(contentReports.id, reportId));

  return true;
}

export async function adminDeleteReport(reportId: number): Promise<boolean> {
  await ensureUserExtendedColumns();
  const deleted = await db
    .delete(contentReports)
    .where(eq(contentReports.id, reportId))
    .returning({ id: contentReports.id });
  return deleted.length > 0;
}

export async function getAdminDashboardBundle(days = 14): Promise<AdminDashboardBundle> {
  await ensureUserExtendedColumns();

  const dateKeys: string[] = [];
  const today = new Date();
  const safeDays = days === 7 || days === 30 ? days : 14;
  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    dateKeys.push(`${y}-${m}-${day}`);
  }

  const [
    userRows,
    postRows,
    commentRows,
    dailyRows,
    followsCountRows,
    savesCountRows,
    notifsCountRows,
    reportsList,
    recentActivityList,
    signupAlertSettings,
    signupAlertLogsList,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        bio: users.bio,
        authProvider: users.authProvider,
        emailVerified: users.emailVerified,
        mfaEnabled: users.mfaEnabled,
        pushNotificationsEnabled: users.pushNotificationsEnabled,
        isSuspended: users.isSuspended,
        createdAt: users.createdAt,
        followersCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.following_id = ${users.id})`,
        followingCount: sql<number>`(SELECT count(*) FROM user_follows uf WHERE uf.follower_id = ${users.id})`,
        commentsCount: sql<number>`(SELECT count(*) FROM post_comments pc WHERE pc.author_id = ${users.id})`,
      })
      .from(users)
      .orderBy(desc(users.createdAt)),
    db
      .select({
        id: posts.id,
        slug: posts.slug,
        title: posts.title,
        category: posts.category,
        status: posts.status,
        authorId: posts.authorId,
        authorName: users.displayName,
        authorEmail: users.email,
        readingTimeMinutes: posts.readingTimeMinutes,
        viewsCount: posts.viewsCount,
        likesCount: posts.likesCount,
        commentsCount: posts.commentsCount,
        publishedAt: posts.publishedAt,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
      })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .orderBy(desc(posts.createdAt)),
    db
      .select({
        id: postComments.id,
        postId: postComments.postId,
        parentId: postComments.parentId,
        postSlug: posts.slug,
        postTitle: posts.title,
        authorId: postComments.authorId,
        authorName: users.displayName,
        authorEmail: users.email,
        authorPhoto: users.photoUrl,
        body: postComments.body,
        createdAt: postComments.createdAt,
      })
      .from(postComments)
      .innerJoin(posts, eq(postComments.postId, posts.id))
      .innerJoin(users, eq(postComments.authorId, users.id))
      .orderBy(desc(postComments.createdAt))
      .limit(120),
    db
      .select({
        dateKey: dailyPostStats.dateKey,
        views: sql<number>`COALESCE(SUM(${dailyPostStats.views}), 0)`,
        likes: sql<number>`COALESCE(SUM(${dailyPostStats.likes}), 0)`,
        comments: sql<number>`COALESCE(SUM(${dailyPostStats.comments}), 0)`,
      })
      .from(dailyPostStats)
      .where(inArray(dailyPostStats.dateKey, dateKeys))
      .groupBy(dailyPostStats.dateKey),
    db.select({ count: sql<number>`count(*)` }).from(userFollows),
    db.select({ count: sql<number>`count(*)` }).from(savedPosts),
    db.select({ count: sql<number>`count(*)` }).from(notifications),
    listAdminReports(100),
    listAdminRecentActivity(60),
    getAdminSettings(),
    listSignupAlertLogs(40),
  ]);

  const userPostStats = new Map<
    number,
    { postsCount: number; publishedCount: number; totalViews: number; totalLikes: number }
  >();
  const catMap = new Map<string, CategoryBreakdown>();

  let publishedPosts = 0;
  let draftPosts = 0;
  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;

  const formattedPosts: AdminPostRow[] = postRows.map((p) => {
    const normalizedCat = normalizeCategory(p.category);
    const status: 'draft' | 'published' = p.status === 'draft' ? 'draft' : 'published';
    if (status === 'published') publishedPosts += 1;
    else draftPosts += 1;

    totalViews += p.viewsCount;
    totalLikes += p.likesCount;
    totalComments += p.commentsCount;

    const uStat = userPostStats.get(p.authorId) ?? {
      postsCount: 0,
      publishedCount: 0,
      totalViews: 0,
      totalLikes: 0,
    };
    uStat.postsCount += 1;
    if (status === 'published') uStat.publishedCount += 1;
    uStat.totalViews += p.viewsCount;
    uStat.totalLikes += p.likesCount;
    userPostStats.set(p.authorId, uStat);

    const catStat = catMap.get(normalizedCat) ?? {
      category: normalizedCat,
      posts: 0,
      views: 0,
      likes: 0,
      comments: 0,
    };
    catStat.posts += 1;
    catStat.views += p.viewsCount;
    catStat.likes += p.likesCount;
    catStat.comments += p.commentsCount;
    catMap.set(normalizedCat, catStat);

    return {
      id: p.id,
      slug: p.slug || String(p.id),
      title: p.title,
      category: normalizedCat,
      status,
      authorId: p.authorId,
      authorName: p.authorName,
      authorEmail: p.authorEmail,
      readingTimeMinutes: p.readingTimeMinutes,
      viewsCount: p.viewsCount,
      likesCount: p.likesCount,
      commentsCount: p.commentsCount,
      publishedAt: p.publishedAt.toISOString(),
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  });

  const formattedUsers: AdminUserRow[] = userRows.map((u) => {
    const uStat = userPostStats.get(u.id) ?? {
      postsCount: 0,
      publishedCount: 0,
      totalViews: 0,
      totalLikes: 0,
    };
    return {
      id: u.id,
      username: u.username || '',
      email: u.email,
      displayName: u.displayName,
      photoUrl: u.photoUrl,
      bio: u.bio,
      authProvider: u.authProvider === 'google' ? 'google' : 'email',
      emailVerified: u.emailVerified,
      mfaEnabled: u.mfaEnabled,
      pushNotificationsEnabled: u.pushNotificationsEnabled,
      isAdmin: isAdminEmail(u.email),
      isSuspended: Boolean(u.isSuspended),
      postsCount: uStat.postsCount,
      publishedCount: uStat.publishedCount,
      totalViews: uStat.totalViews,
      totalLikes: uStat.totalLikes,
      followersCount: Number(u.followersCount ?? 0),
      followingCount: Number(u.followingCount ?? 0),
      commentsCount: Number(u.commentsCount ?? 0),
      createdAt: u.createdAt.toISOString(),
    };
  });

  const formattedComments: AdminCommentRow[] = commentRows.map((c) => ({
    id: c.id,
    postId: c.postId,
    parentId: c.parentId ?? null,
    postSlug: c.postSlug || String(c.postId),
    postTitle: c.postTitle,
    authorId: c.authorId,
    authorName: c.authorName,
    authorEmail: c.authorEmail,
    authorPhoto: c.authorPhoto,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
  }));

  const dailyMap = new Map<string, DailyStatPoint>();
  for (const key of dateKeys) {
    dailyMap.set(key, { dateKey: key, views: 0, likes: 0, comments: 0 });
  }
  for (const row of dailyRows) {
    const pt = dailyMap.get(row.dateKey);
    if (pt) {
      pt.views = Number(row.views ?? 0);
      pt.likes = Number(row.likes ?? 0);
      pt.comments = Number(row.comments ?? 0);
    }
  }

  const verifiedUsers = formattedUsers.filter((u) => u.emailVerified).length;
  const mfaUsers = formattedUsers.filter((u) => u.mfaEnabled).length;
  const suspendedUsers = formattedUsers.filter((u) => u.isSuspended).length;
  const openReports = reportsList.filter((r) => r.status === 'open').length;
  const engagementRate =
    totalViews > 0
      ? Number((((totalLikes + totalComments) / totalViews) * 100).toFixed(1))
      : 0;

  return {
    kpis: {
      totalUsers: formattedUsers.length,
      verifiedUsers,
      mfaUsers,
      suspendedUsers,
      totalPosts: formattedPosts.length,
      publishedPosts,
      draftPosts,
      totalViews,
      totalLikes,
      totalComments,
      totalFollows: Number(followsCountRows[0]?.count ?? 0),
      totalSaves: Number(savesCountRows[0]?.count ?? 0),
      totalNotifications: Number(notifsCountRows[0]?.count ?? 0),
      openReports,
      totalReports: reportsList.length,
      engagementRate,
    },
    dailySeries: Array.from(dailyMap.values()),
    categoryBreakdown: Array.from(catMap.values()).sort((a, b) => b.views - a.views),
    users: formattedUsers,
    posts: formattedPosts,
    comments: formattedComments,
    reports: reportsList,
    recentActivity: recentActivityList,
    signupAlertSettings,
    signupAlertLogs: signupAlertLogsList,
  };
}

export async function adminUpdatePost(
  postId: number,
  input: {
    status?: 'published' | 'draft';
    category?: BlogCategory;
    title?: string;
  }
) {
  const [existing] = await db
    .select()
    .from(posts)
    .where(eq(posts.id, postId))
    .limit(1);
  if (!existing) return null;

  const updates: Partial<typeof posts.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.status === 'published' || input.status === 'draft') {
    updates.status = input.status;
    if (existing.status === 'draft' && input.status === 'published') {
      updates.publishedAt = new Date();
    }
  }
  if (input.category) {
    updates.category = input.category;
  }
  if (typeof input.title === 'string' && input.title.trim()) {
    updates.title = input.title.trim().slice(0, 160);
  }

  const [updated] = await db
    .update(posts)
    .set(updates)
    .where(eq(posts.id, postId))
    .returning();

  invalidatePublicPostCaches();
  return updated ?? null;
}

export async function adminBulkUpdatePosts(
  postIds: number[],
  input: { status?: 'published' | 'draft'; category?: BlogCategory }
): Promise<number> {
  if (postIds.length === 0) return 0;
  const updates: Partial<typeof posts.$inferInsert> = { updatedAt: new Date() };
  if (input.status === 'published' || input.status === 'draft') {
    updates.status = input.status;
  }
  if (input.category) {
    updates.category = input.category;
  }
  const updated = await db
    .update(posts)
    .set(updates)
    .where(inArray(posts.id, postIds))
    .returning({ id: posts.id });
  if (updated.length > 0) invalidatePublicPostCaches();
  return updated.length;
}

export async function adminBulkDeletePosts(postIds: number[]): Promise<number> {
  if (postIds.length === 0) return 0;
  const deleted = await db
    .delete(posts)
    .where(inArray(posts.id, postIds))
    .returning({ id: posts.id });
  if (deleted.length > 0) invalidatePublicPostCaches();
  return deleted.length;
}

export async function adminDeletePost(postId: number): Promise<boolean> {
  const [existing] = await db
    .select({
      id: posts.id,
      authorId: posts.authorId,
      repostOfId: posts.repostOfId,
    })
    .from(posts)
    .where(eq(posts.id, postId))
    .limit(1);

  if (!existing) return false;

  const deleted = await db
    .delete(posts)
    .where(eq(posts.id, postId))
    .returning({ id: posts.id });
  if (deleted.length > 0) {
    if (existing.repostOfId) {
      await db
        .delete(postReposts)
        .where(
          and(
            eq(postReposts.postId, existing.repostOfId),
            eq(postReposts.userId, existing.authorId)
          )
        );
      await db
        .update(posts)
        .set({
          repostsCount: sql`GREATEST(${posts.repostsCount} - 1, 0)`,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, existing.repostOfId));
    }
    invalidatePublicPostCaches();
  }
  return deleted.length > 0;
}

export async function adminUpdateUser(
  targetUserId: number,
  input: {
    emailVerified?: boolean;
    mfaEnabled?: boolean;
    isSuspended?: boolean;
    displayName?: string;
    bio?: string;
  }
) {
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  if (!existing) return null;

  const updates: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof input.emailVerified === 'boolean') {
    updates.emailVerified = input.emailVerified;
  }
  if (typeof input.mfaEnabled === 'boolean') {
    updates.mfaEnabled = input.mfaEnabled;
    if (!input.mfaEnabled) {
      updates.totpSecret = '';
    }
  }
  if (typeof input.isSuspended === 'boolean') {
    if (input.isSuspended && isAdminEmail(existing.email)) {
      throw new Error('Primary admin account cannot be suspended.');
    }
    updates.isSuspended = input.isSuspended;
  }
  if (typeof input.displayName === 'string' && input.displayName.trim()) {
    updates.displayName = input.displayName.trim().slice(0, 80);
  }
  if (typeof input.bio === 'string') {
    updates.bio = input.bio.trim().slice(0, 300);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, targetUserId))
    .returning();

  invalidatePublicPostCaches();
  return updated ?? null;
}

export async function adminDeleteUser(
  targetUserId: number,
  requesterUserId: number
): Promise<{ deleted: boolean; reason?: string }> {
  if (targetUserId === requesterUserId) {
    return { deleted: false, reason: 'You cannot delete your own admin account.' };
  }
  const [target] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  if (!target) {
    return { deleted: false, reason: 'User not found.' };
  }
  if (isAdminEmail(target.email)) {
    return { deleted: false, reason: 'Primary admin account cannot be deleted.' };
  }

  await db.delete(users).where(eq(users.id, targetUserId));
  invalidatePublicPostCaches();
  return { deleted: true };
}

export async function adminDeleteComment(commentId: number): Promise<boolean> {
  return await db.transaction(async (tx) => {
    const [comment] = await tx
      .select({ id: postComments.id, postId: postComments.postId })
      .from(postComments)
      .where(eq(postComments.id, commentId))
      .limit(1);
    if (!comment) return false;

    await tx.delete(postComments).where(eq(postComments.id, commentId));
    const [remaining] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(postComments)
      .where(eq(postComments.postId, comment.postId));
    await tx
      .update(posts)
      .set({
        commentsCount: Number(remaining?.count ?? 0),
        updatedAt: new Date(),
      })
      .where(eq(posts.id, comment.postId));

    invalidatePublicPostCaches();
    return true;
  });
}

export async function adminBulkDeleteComments(commentIds: number[]): Promise<number> {
  if (commentIds.length === 0) return 0;
  return await db.transaction(async (tx) => {
    const targets = await tx
      .select({ id: postComments.id, postId: postComments.postId })
      .from(postComments)
      .where(inArray(postComments.id, commentIds));
    if (targets.length === 0) return 0;

    const postIds = Array.from(new Set(targets.map((t) => t.postId)));

    await tx
      .delete(postComments)
      .where(inArray(postComments.id, targets.map((t) => t.id)));

    for (const postId of postIds) {
      const [remaining] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(postComments)
        .where(eq(postComments.postId, postId));
      await tx
        .update(posts)
        .set({
          commentsCount: Number(remaining?.count ?? 0),
          updatedAt: new Date(),
        })
        .where(eq(posts.id, postId));
    }

    invalidatePublicPostCaches();
    return targets.length;
  });
}

async function attachCourseLessonsToPosts(mappedPosts: BlogPost[]): Promise<BlogPost[]> {
  const coursePostIds = mappedPosts
    .filter((p) => p.templateType === 'course')
    .map((p) => p.id);
  if (coursePostIds.length === 0) return mappedPosts;

  const lessonRows = await db
    .select()
    .from(courseLessons)
    .where(inArray(courseLessons.postId, coursePostIds))
    .orderBy(asc(courseLessons.position), asc(courseLessons.id));

  if (lessonRows.length === 0) return mappedPosts;

  const lessonIds = lessonRows.map((l) => l.id);
  const topicRows = await db
    .select()
    .from(courseTopics)
    .where(inArray(courseTopics.lessonId, lessonIds))
    .orderBy(asc(courseTopics.position), asc(courseTopics.id));

  const topicsByLesson = new Map<number, CourseLessonItem['topics']>();
  for (const t of topicRows) {
    const arr = topicsByLesson.get(t.lessonId) ?? [];
    arr.push({
      id: t.id,
      title: t.title,
      contentHtml: t.contentHtml,
      templateType: normalizeTemplateType(t.templateType),
      templateData:
        t.templateData && typeof t.templateData === 'object'
          ? (t.templateData as PostTemplateData)
          : {},
      position: t.position,
    });
    topicsByLesson.set(t.lessonId, arr);
  }

  const lessonsByPost = new Map<number, CourseLessonItem[]>();
  for (const l of lessonRows) {
    const arr = lessonsByPost.get(l.postId) ?? [];
    arr.push({
      id: l.id,
      title: l.title,
      description: l.description,
      position: l.position,
      topics: topicsByLesson.get(l.id) ?? [],
    });
    lessonsByPost.set(l.postId, arr);
  }

  return mappedPosts.map((post) =>
    post.templateType === 'course'
      ? { ...post, courseLessons: lessonsByPost.get(post.id) ?? [] }
      : post
  );
}

export async function recordUserActivity(
  userId: number,
  input: {
    type: UserActivityType;
    queryText?: string;
    targetType?: string;
    targetId?: number | null;
    targetSlug?: string;
    targetTitle?: string;
    targetUrl?: string;
  }
): Promise<UserActivityItem | null> {
  try {
    await ensureUserExtendedColumns();
    const queryText = (input.queryText || '').trim().slice(0, 140);
    const targetType = (input.targetType || '').trim().slice(0, 40);
    const targetSlug = (input.targetSlug || '').trim().slice(0, 140);
    const targetTitle = (input.targetTitle || '').trim().slice(0, 180);
    const targetUrl = (input.targetUrl || '').trim().slice(0, 300);
    const targetId =
      typeof input.targetId === 'number' && Number.isInteger(input.targetId) && input.targetId > 0
        ? input.targetId
        : null;

    if (!queryText && !targetTitle && !targetUrl) return null;

    // Remove duplicate previous entry for the same search term or target URL
    if (input.type === 'search' && queryText) {
      await db
        .delete(userActivities)
        .where(
          and(
            eq(userActivities.userId, userId),
            eq(userActivities.type, 'search'),
            ilike(userActivities.queryText, queryText)
          )
        );
    } else if (targetUrl) {
      await db
        .delete(userActivities)
        .where(
          and(
            eq(userActivities.userId, userId),
            eq(userActivities.type, input.type),
            eq(userActivities.targetUrl, targetUrl)
          )
        );
    }

    const [created] = await db
      .insert(userActivities)
      .values({
        userId,
        type: input.type,
        queryText,
        targetType,
        targetId,
        targetSlug,
        targetTitle,
        targetUrl,
      })
      .returning();

    // Trim older history beyond 50 records per user
    const oldRows = await db
      .select({ id: userActivities.id })
      .from(userActivities)
      .where(eq(userActivities.userId, userId))
      .orderBy(desc(userActivities.createdAt), desc(userActivities.id))
      .offset(50);
    if (oldRows.length > 0) {
      await db
        .delete(userActivities)
        .where(inArray(userActivities.id, oldRows.map((r) => r.id)));
    }

    return created
      ? {
          id: created.id,
          type: created.type as UserActivityType,
          queryText: created.queryText,
          targetType: created.targetType,
          targetId: created.targetId ?? null,
          targetSlug: created.targetSlug,
          targetTitle: created.targetTitle,
          targetUrl: created.targetUrl,
          createdAt: created.createdAt.toISOString(),
        }
      : null;
  } catch (error) {
    console.error('Database query failed (recordUserActivity):', error);
    return null;
  }
}

export async function listUserActivities(
  userId: number,
  limit = 16
): Promise<UserActivityItem[]> {
  try {
    await ensureUserExtendedColumns();
    const safeLimit = Math.min(Math.max(limit, 1), 40);
    const rows = await db
      .select()
      .from(userActivities)
      .where(eq(userActivities.userId, userId))
      .orderBy(desc(userActivities.createdAt), desc(userActivities.id))
      .limit(safeLimit);

    return rows.map((row) => ({
      id: row.id,
      type: row.type as UserActivityType,
      queryText: row.queryText,
      targetType: row.targetType,
      targetId: row.targetId ?? null,
      targetSlug: row.targetSlug,
      targetTitle: row.targetTitle,
      targetUrl: row.targetUrl,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listUserActivities):', error);
    return [];
  }
}

export async function deleteUserActivity(
  userId: number,
  activityId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(userActivities)
      .where(and(eq(userActivities.id, activityId), eq(userActivities.userId, userId)))
      .returning({ id: userActivities.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed (deleteUserActivity):', error);
    return false;
  }
}

export async function clearUserActivities(userId: number): Promise<void> {
  try {
    await db.delete(userActivities).where(eq(userActivities.userId, userId));
  } catch (error) {
    console.error('Database query failed (clearUserActivities):', error);
  }
}
